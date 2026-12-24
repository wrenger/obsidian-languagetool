import { EditorView, Tooltip, hoverTooltip } from "@codemirror/view";
import { Extension } from "@codemirror/state";
import { lintClass } from "../helpers";
import { ButtonComponent, setIcon } from "obsidian";
import { default as LanguageToolPlugin } from "../main";
import { clearUnderlinesInRange, underlineDecoration, clearMatchingUnderlines } from "./underlines";
import * as api from "../api";
import { SUGGESTIONS } from "../settings";

function createTooltip(
    plugin: LanguageToolPlugin,
    view: EditorView,
    match: api.LTMatch,
    range: api.LTRange,
): HTMLElement {
    const replacements = match.replacements.slice(0, SUGGESTIONS / 2);
    const category = match.categoryId;
    const ruleId = match.ruleId;
    const categoryClass = lintClass(category, ruleId);

    return createDiv({ cls: ["lt-tooltip", categoryClass] }, root => {
        if (match.title) root.createSpan({ cls: "lt-title", text: match.title });
        if (match.message) root.createSpan({ cls: "lt-message", text: match.message });

        root.createDiv({ cls: "lt-bottom" }, bottom => {
            bottom.createDiv({ cls: "lt-buttoncontainer" }, container => {
                for (const btnText of replacements) {
                    const button = new ButtonComponent(container);
                    button.setButtonText(btnText || "(delete)");
                    button.onClick(() => {
                        view.dispatch({
                            changes: [{ ...range, insert: btnText }],
                            effects: [clearUnderlinesInRange.of(range)],
                        });
                    });
                }
            });
        });

        root.createDiv({ cls: "lt-ignore-container" }, container => {
            if (categoryClass === "lt-major") {
                container.createDiv({ cls: "lt-ignore-btn" }, button => {
                    setIcon(button.createSpan(), "plus-with-circle");
                    button.createSpan({ text: "Add to dictionary" });
                    button.onclick = async () => {
                        // Add to global dictionary
                        let dictionary = new Set(plugin.settings.options.dictionary);
                        dictionary.add(match.text.trim());
                        await plugin.settings.update({ dictionary: [...dictionary].sort() });
                        // Remove other underlines with the same word
                        view.dispatch({
                            effects: [clearMatchingUnderlines.of(m => m.text === match.text)],
                        });
                    };
                });
            } else {
                container.createDiv({ cls: "lt-ignore-btn" }, button => {
                    setIcon(button.createSpan(), "cross");
                    button.createSpan({ text: "Ignore" });
                    button.onclick = () =>
                        view.dispatch({ effects: [clearUnderlinesInRange.of(range)] });
                });
                if (category !== "SYNONYMS") {
                    container.createDiv({ cls: "lt-ignore-btn" }, button => {
                        setIcon(button.createSpan(), "circle-off");
                        button.createSpan({ text: "Disable rule" });
                        button.onclick = async () => {
                            let disabledRules = new Set(plugin.settings.options.disabledRules);
                            disabledRules.add(ruleId);
                            await plugin.settings.update({
                                disabledRules: [...disabledRules].sort(),
                            });

                            // Remove other underlines of the same rule
                            view.dispatch({
                                effects: [
                                    clearMatchingUnderlines.of(match => match.ruleId === ruleId),
                                ],
                            });
                        };
                    });
                }
            }
            container.createDiv({ cls: "lt-info-container" }, container => {
                container.createDiv({ cls: "lt-info-button clickable-icon" }, button => {
                    setIcon(button, "info");
                    button.onclick = () => {
                        root.querySelector(".lt-info-box")?.toggleAttribute("hidden");
                    };
                });
            });
        });
        const infoAttr: Record<string, string | number | boolean> = {};
        if (!plugin.settings.options.debugMode) infoAttr.hidden = true;
        root.createDiv({ cls: "lt-info-box", attr: infoAttr }, popup => {
            // \u00A0 is a non-breaking space
            popup.createDiv({ cls: "lt-info", text: `Category:\u00A0${category}` });
            popup.createDiv({ cls: "lt-info", text: `Rule:\u00A0${ruleId}` });
            popup.createDiv({ cls: "lt-info", text: `Match:\u00A0${JSON.stringify(match.text)}` });
            popup.createDiv({
                cls: "lt-info",
                text: `Document:\u00A0${JSON.stringify(view.state.doc.sliceString(range.from, range.to))} (${range.from}-${range.to})`,
            });
            popup.createDiv({ cls: "lt-info", text: "Data:" });
            popup.createEl("pre", {
                cls: "lt-info lt-info-data",
                text: JSON.stringify(match.data, null, 2),
            });
        });
    });
}

function lintTooltip(
    plugin: LanguageToolPlugin,
    view: EditorView,
    pos: number,
    side: -1 | 1,
): Tooltip | null {
    const state = view.state;
    const underlines = state.field(underlineDecoration);
    if (underlines.size === 0 || state.selection.ranges.length > 1) return null;

    let cursor = underlines.iter(pos);
    if (cursor.value != null && cursor.from <= pos && cursor.to >= pos) {
        let match = (cursor.value.spec as { underline: api.LTLint }).underline;
        return {
            pos: cursor.from,
            end: cursor.to,
            above: true,
            strictSide: false,
            arrow: false,
            clip: false,
            create: view => ({ dom: createTooltip(plugin, view, match, cursor) }),
        };
    }
    return null;
}

export function buildHoverTooltip(plugin: LanguageToolPlugin): Extension {
    return hoverTooltip(lintTooltip.bind(null, plugin), { hideOnChange: true });
}

export const baseTheme = EditorView.baseTheme({
    ".cm-tooltip.cm-tooltip-hover": {
        padding: "var(--size-2-3)",
        border: "1px solid var(--background-modifier-border-hover)",
        backgroundColor: "var(--background-secondary)",
        borderRadius: "var(--radius-m)",
        boxShadow: "var(--shadow-s)",
        zIndex: "var(--layer-menu)",
        userSelect: "none",
        overflow: "hidden",
        "& > .lt-tooltip": {
            fontFamily: "var(--default-font)",
            fontSize: "var(--font-ui-small)",
            width: "300px",
            lineHeight: 1.5,
            "& > .lt-title": {
                display: "block",
                fontWeight: 600,
                marginBottom: "6px",
                padding: "0 12px",
                textDecoration: "underline 2px var(--lt-highlight)",
                "-webkit-text-decoration": "underline 2px var(--lt-highlight)",
            },
            "& > .lt-message": { display: "block", padding: "0 12px" },
            "& > .lt-bottom": {
                minHeight: "10px",
                padding: "0 12px",
                position: "relative",
                "& > .lt-buttoncontainer": {
                    "&:not(:empty)": { paddingTop: "10px" },
                    "& > button": { marginRight: "4px", marginBottom: "4px", padding: "4px 6px" },
                },
            },
            "& > .lt-ignore-container": {
                display: "flex",
                "& > .lt-ignore-btn": {
                    fontSize: "var(--font-ui-small)",
                    padding: "4px",
                    display: "flex",
                    flex: 1,
                    width: "100%",
                    textAlign: "left",
                    alignItems: "center",
                    lineHeight: 1,
                    color: "var(--text-muted)",
                    "& > span": { display: "flex", "&:last-child": { marginLeft: "5px" } },
                    "&:hover": { color: "var(--text-normal)" },
                },
                "& > .lt-info-container": {
                    display: "flex",
                    flex: 0,
                    "& > .lt-info-button": { color: "var(--text-faint)", height: "100%" },
                },
            },
            "& > .lt-info-box": {
                padding: "5px 12px 5px 12px",
                maxHeight: "200px",
                overflow: "auto",
                color: "var(--text-muted)",
                "& > .lt-info": { margin: "2px 0", wordBreak: "break-word" },
                "& > .lt-info-data": {
                    margin: "2px 0",
                    padding: "4px 6px",
                    fontSize: "var(--code-size)",
                    fontFamily: "var(--font-monospace)",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    backgroundColor: "var(--background-primary)",
                    borderRadius: "var(--radius-s)",
                },
            },
        },
    },
    ".lt-underline": {
        cursor: "pointer",
        transition: "background-color 100ms ease-out",
        textDecoration: "wavy underline var(--lt-highlight)",
        "-webkit-text-decoration": "wavy underline var(--lt-highlight)",
        "&:hover": { backgroundColor: "color-mix(in srgb, var(--lt-highlight), transparent 80%)" },
    },
});
