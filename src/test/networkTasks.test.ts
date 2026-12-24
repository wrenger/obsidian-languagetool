import { pluginStorage } from "./obsidian";
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { EditorState, StateEffect, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { addUnderline, underlineDecoration } from "../editor/underlines";
import type { App, MarkdownFileInfo, PluginManifest, RequestUrlResponse } from "obsidian";
import type { RefreshableTask } from "../refreshableTask";
import type { LTOptions } from "../settings";

let saved: LTOptions | undefined;
let remote: Set<string>;


const { default: LanguageToolPlugin } = await import("../main");
const api = await import("../api");
const { editorInfoField } = await import("obsidian");
const { LTSettingsTab } = await import("../settings");
const { words: requestWords, wordsAdd: addWord, wordsDel: deleteWord } = api;
type TestPlugin = InstanceType<typeof LanguageToolPlugin>;
const plugins: TestPlugin[] = [];
let plugin: TestPlugin;
let originalWindow: PropertyDescriptor | undefined;

function createPlugin() {
    const app = { secretStorage: { getSecret: () => "key" } } as unknown as App;
    const current = new LanguageToolPlugin(app, {} as PluginManifest);
    plugins.push(current);
    return current;
}

function dictionaryTask(current = plugin): RefreshableTask {
    return (current as unknown as { dictionaryTask: RefreshableTask }).dictionaryTask;
}

function mockRemote() {
    spyOn(api, "words").mockImplementation(async () => [...remote]);
    spyOn(api, "wordsAdd").mockImplementation(async (_options, _key, word) => {
        remote.add(word);
        return true;
    });
    spyOn(api, "wordsDel").mockImplementation(async (_options, _key, word) => remote.delete(word));
}

beforeEach(async () => {
    saved = undefined;
    remote = new Set();
    originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { setTimeout: mock(() => 1), clearTimeout: mock(() => {}) },
    });
    spyOn(pluginStorage, "saveData").mockImplementation(async data => {
        saved = structuredClone(data) as LTOptions;
    });
    spyOn(pluginStorage, "loadData").mockImplementation(async () => structuredClone(saved));
    spyOn(console, "error").mockImplementation(() => {});
    spyOn(api, "languages").mockResolvedValue([]);
    mockRemote();
    plugin = createPlugin();
    await plugin.settings.update({ endpoint: "premium", username: "test@example.com" });
    await dictionaryTask().ensure();
});

afterEach(() => {
    for (const current of plugins) {
        const tasks = current as unknown as { languageTask: RefreshableTask; dictionaryTask: RefreshableTask };
        tasks.languageTask.dispose();
        tasks.dictionaryTask.dispose();
    }
    plugins.length = 0;
    mock.restore();
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
});

test.each([
    { categoryId: "TYPOS", ruleId: "TEST_RULE", expectedUnderlines: 0 },
    { categoryId: "GRAMMAR", ruleId: "TEST_SPELLING_RULE", expectedUnderlines: 0 },
    { categoryId: "STYLE", ruleId: "QB_NEW_EN_TEST_ORTHOGRAPHY", expectedUnderlines: 0 },
    { categoryId: "GRAMMAR", ruleId: "TEST_RULE", expectedUnderlines: 1 },
    { categoryId: "STYLE", ruleId: "TEST_RULE", expectedUnderlines: 1 },
])(
    "dictionary entries filter only spelling errors across repeated checks without sync: %o",
    async ({ categoryId, ruleId, expectedUnderlines }) => {
        const match = {
            text: " word ",
            range: { from: 0, to: 6 },
            categoryId,
            ruleId,
            title: "",
            message: "",
            replacements: [],
            data: null,
        };
        spyOn(api, "check").mockResolvedValue([match]);
        spyOn(plugin, "getEditorSettings").mockImplementation(() => plugin.settings.options);
        let underlines = 0;
        const editor = {
            state: EditorState.create({ doc: " word " }),
            dispatch: (transaction: { effects: StateEffect<unknown>[] }) => {
                underlines = transaction.effects.filter(effect => effect.is(addUnderline)).length;
            },
        } as unknown as EditorView;

        await plugin.runDetection(editor);
        expect(underlines).toBe(1);

        await plugin.settings.update({ dictionary: ["word"], syncDictionary: false });
        for (let check = 0; check < 2; check++) {
            await plugin.runDetection(editor);
            expect(underlines).toBe(expectedUnderlines);
        }
        expect(api.wordsAdd).not.toHaveBeenCalled();
    },
);

test("note dictionary extends the global dictionary without modifying it", async () => {
    await plugin.settings.update({ dictionary: ["global"], syncDictionary: false });
    // The editor's own file has to be used, even if another one is active
    Object.assign(plugin.app, {
        workspace: { getActiveFile: () => "active.md" },
        metadataCache: {
            getFileCache: (file: unknown) => ({
                frontmatter: { "lt-dictionary": file === "own.md" ? ["note", "global"] : ["other"] },
            }),
        },
    });
    const info = { file: "own.md" } as unknown as MarkdownFileInfo;
    const state = EditorState.create({ extensions: [editorInfoField.init(() => info)] });

    expect(plugin.getEditorSettings(state).dictionary).toEqual(["global", "note"]);
    expect(plugin.getEditorSettings(EditorState.create()).dictionary).toEqual(["global", "other"]);
    expect(plugin.settings.options.dictionary).toEqual(["global"]);
});

/** Records menu entries, so that they can be clicked after the menu was built */
class FakeMenu {
    items: { title: unknown; click?: () => unknown; submenu?: FakeMenu }[] = [];
    addSeparator() {}
    addItem(build: (item: unknown) => void) {
        const entry: FakeMenu["items"][number] = { title: "" };
        this.items.push(entry);
        build({
            setTitle: (title: unknown) => (entry.title = title),
            setIcon() {},
            setSection() {},
            setSubmenu: () => (entry.submenu = new FakeMenu()),
            onClick: (click: () => unknown) => (entry.click = click),
        });
    }
    find(title: string) {
        return this.items.find(item => item.title === title);
    }
}

function openMenu(categoryId: string) {
    const lint = (text: string, from: number) =>
        addUnderline.of({
            text,
            range: { from, to: from + text.length },
            categoryId,
            ruleId: categoryId,
            title: "",
            message: "",
            replacements: ["fixed"],
            data: null,
        });
    const editor = {
        state: EditorState.create({ doc: "frst scnd frst", extensions: [underlineDecoration] }),
        dispatch(spec: TransactionSpec) {
            this.state = this.state.update(spec).state;
        },
    };
    editor.dispatch({ effects: [lint("frst", 0), lint("scnd", 5), lint("frst", 10)] });
    const menu = new FakeMenu();
    (
        plugin as unknown as { populateSuggestionMenu(menu: unknown, editor: unknown): boolean }
    ).populateSuggestionMenu(menu, editor);
    return { editor, submenu: menu.items[0].submenu! };
}

test("context menu applies suggestions to the selected underline", () => {
    const { editor, submenu } = openMenu("TYPOS");
    submenu.find('"fixed"')!.click!();
    expect(editor.state.doc.toString()).toBe("fixed scnd frst");
    expect(editor.state.field(underlineDecoration).size).toBe(2);
});

test("context menu ignores only the selected underline", () => {
    const { editor, submenu } = openMenu("SYNONYMS");
    expect(submenu.find("Add to dictionary")).toBeUndefined();
    submenu.find("Ignore suggestion")!.click!();
    const remaining: number[] = [];
    editor.state.field(underlineDecoration).between(0, 14, from => void remaining.push(from));
    expect(remaining).toEqual([5, 10]);
});

test("context menu adds words without waiting for the dictionary sync", async () => {
    await plugin.settings.update({ syncDictionary: true });
    await dictionaryTask().ensure();
    spyOn(api, "wordsAdd").mockImplementation(() => new Promise(() => {}));
    const { editor, submenu } = openMenu("TYPOS");
    await submenu.find("Add to dictionary")!.click!();
    expect(plugin.settings.options.dictionary).toContain("frst");
    expect(editor.state.field(underlineDecoration).size).toBe(1);
});

test("migrates unsynchronized edits from the remote snapshot", async () => {
    spyOn(plugin, "loadData").mockResolvedValue({
        endpoint: "premium",
        serverUrl: plugin.settings.options.serverUrl,
        username: "test@example.com",
        dictionary: ["keep", "local-new", "remote-deleted"],
        remoteDictionary: ["keep", "local-deleted", "remote-deleted"],
        syncDictionary: true,
    });
    remote = new Set(["keep", "local-deleted", "remote-new"]);
    await plugin.settings.load();
    expect(saved).not.toHaveProperty("remoteDictionary");
    await plugin.syncDictionary();
    expect([...remote].sort()).toEqual(["keep", "local-new", "remote-new"]);
    expect(saved!.dictionary).toEqual([...remote].sort());
    expect(saved!.pendingDictEdits).toEqual([]);
});

test("enabling sync merges existing local and remote words", async () => {
    await plugin.settings.update({ dictionary: ["local", "shared"] });
    remote = new Set(["remote", "shared"]);

    await plugin.settings.update({ syncDictionary: true });
    await dictionaryTask().ensure();

    expect([...remote].sort()).toEqual(["local", "remote", "shared"]);
    expect(saved!.dictionary).toEqual(["local", "remote", "shared"]);
    expect(saved!.pendingDictEdits).toEqual([]);
});

test("disabling stops remaining in-flight edits and ignores their results", async () => {
    let finish!: () => void;
    let started!: () => void;
    const writing = new Promise<void>(resolve => { finish = resolve; });
    const startedWriting = new Promise<void>(resolve => { started = resolve; });
    spyOn(api, "wordsAdd").mockImplementation(async (_options, _key, word) => {
        started();
        await writing;
        remote.add(word);
        return true;
    });
    await plugin.settings.update({ dictionary: ["first", "second"], syncDictionary: true });
    await startedWriting;
    await plugin.settings.update({ syncDictionary: false });
    finish();
    await dictionaryTask().ensure();

    expect(api.wordsAdd).toHaveBeenCalledTimes(1);
    expect(api.words).not.toHaveBeenCalled();
    expect(saved!.dictionary).toEqual(["first", "second"]);
    expect(saved!.pendingDictEdits).toEqual([]);
});

test("loading disabled sync discards persisted pending edits", async () => {
    spyOn(plugin, "loadData").mockResolvedValue({
        ...plugin.settings.options,
        dictionary: ["local"],
        syncDictionary: false,
        pendingDictEdits: [{ word: "remote", present: false, revision: 1 }],
    });
    await plugin.settings.load();
    expect(saved!.dictionary).toEqual(["local"]);
    expect(saved!.pendingDictEdits).toEqual([]);
});

test("offline edits coalesce, survive restart, and replay when connected", async () => {
    const offline = new api.RequestError("offline", true);
    spyOn(api, "wordsAdd").mockRejectedValue(offline);
    spyOn(api, "wordsDel").mockRejectedValue(offline);
    await plugin.settings.update({ dictionary: ["word"], syncDictionary: true });
    await dictionaryTask().ensure();
    await plugin.settings.update({ dictionary: [] });
    await dictionaryTask().ensure();
    expect(saved!.pendingDictEdits).toEqual([
        expect.objectContaining({ word: "word", present: false }),
    ]);
    await plugin.settings.update({ dictionary: ["added"] });
    await dictionaryTask().ensure();
    dictionaryTask().dispose();

    remote.add("word");
    mockRemote();
    const restarted = createPlugin();
    await restarted.settings.load();
    await restarted.syncDictionary();
    expect([...remote]).toEqual(["added"]);
    expect(saved!.dictionary).toEqual(["added"]);
    expect(saved!.pendingDictEdits).toEqual([]);
});

test("a newer edit survives an in-flight write", async () => {
    await plugin.settings.update({ dictionary: ["word"], syncDictionary: true });
    await dictionaryTask().ensure();
    let finish!: () => void;
    let started!: () => void;
    const writing = new Promise<void>(resolve => { finish = resolve; });
    const startedWriting = new Promise<void>(resolve => { started = resolve; });
    spyOn(api, "wordsDel").mockImplementation(async (_options, _key, word) => {
        started();
        await writing;
        return remote.delete(word);
    });
    await plugin.settings.update({ dictionary: [] });
    await startedWriting;
    await plugin.settings.update({ dictionary: ["word"] });
    finish();
    await dictionaryTask().ensure();
    expect([...remote]).toEqual(["word"]);
    expect(saved!.dictionary).toEqual(["word"]);
    expect(saved!.pendingDictEdits).toEqual([]);
});

test.each([{ username: "other@example.com" }, { endpoint: "public" as const }])(
    "changing connection settings discards pending edits",
    async options => {
        spyOn(api, "wordsAdd").mockRejectedValue(new api.RequestError("offline", true));
        await plugin.settings.update({ dictionary: ["word"], syncDictionary: true });
        await dictionaryTask().ensure();
        expect(saved!.pendingDictEdits).toHaveLength(1);

        await plugin.settings.update(options);
        expect(saved!.pendingDictEdits).toEqual([]);
        expect(saved!.dictionary).toEqual(["word"]);
    },
);

test("explicit synchronization pulls remote additions and removals", async () => {
    await plugin.settings.update({ syncDictionary: true });
    await dictionaryTask().ensure();
    remote.add("remote-new");
    await plugin.syncDictionary();
    expect(saved!.dictionary).toEqual(["remote-new"]);
    remote.clear();
    await plugin.syncDictionary();
    expect(saved!.dictionary).toEqual([]);
});

test("local edits are saved before network writes", async () => {
    let finish!: () => void;
    const saving = new Promise<void>(resolve => { finish = resolve; });
    spyOn(plugin, "saveData").mockImplementationOnce(async data => {
        await saving;
        saved = structuredClone(data);
    });
    const editing = plugin.settings.update({ dictionary: ["word"], syncDictionary: true });
    await Promise.resolve();
    expect(api.wordsAdd).not.toHaveBeenCalled();
    finish();
    await editing;
    await dictionaryTask().ensure();
    expect([...remote]).toEqual(["word"]);
    expect(saved!.pendingDictEdits).toEqual([]);
});

test("updates serialize and reject sync results made obsolete while queued", async () => {
    let finish!: () => void;
    const saving = new Promise<void>(resolve => { finish = resolve; });
    const saves = spyOn(plugin, "saveData").mockImplementation(async data => {
        await saving;
        saved = structuredClone(data);
    });
    const editing = plugin.settings.update({ dictionary: ["word"] });
    const language = plugin.settings.update({ staticLanguage: "de-DE" });
    const syncing = plugin.settings.applyDictionarySync([], [], () =>
        plugin.settings.options.dictionary.length === 0,
    );
    await Promise.resolve();
    expect(saves).toHaveBeenCalledTimes(1);
    expect(plugin.settings.options.dictionary).toEqual([]);
    finish();
    await Promise.all([editing, language, syncing]);
    expect(saves).toHaveBeenCalledTimes(2);
    expect(saved!.dictionary).toEqual(["word"]);
    expect(saved!.staticLanguage).toBe("de-DE");
    expect(saved!.pendingDictEdits).toEqual([]);
});

test("preferred language toggles persist multiple languages without duplicates", async () => {
    const tab = new LTSettingsTab(plugin.app, plugin);
    expect(tab.getControlValue("preferredLanguages.de")).toBe(false);
    await Promise.all([
        tab.setControlValue("preferredLanguages.de", true),
        tab.setControlValue("preferredLanguages.fr", true),
    ]);
    await tab.setControlValue("preferredLanguages.de", true);
    expect(saved!.preferredLanguages).toEqual(["de", "fr"]);
    expect(tab.getControlValue("preferredLanguages.fr")).toBe(true);
    await tab.setControlValue("preferredLanguages.de", false);
    expect(saved!.preferredLanguages).toEqual(["fr"]);
    expect(tab.getControlValue("preferredLanguages.de")).toBe(false);
});

test.each([
    "preferredLanguages",
    "dictionary",
    "enabledCategories",
    "disabledCategories",
    "enabledRules",
    "disabledRules",
] as const)("overlapping %s edits use the latest committed list", async key => {
    await plugin.settings.update({ [key]: ["keep", "remove"] });
    let finish!: () => void;
    let started!: () => void;
    const saving = new Promise<void>(resolve => { finish = resolve; });
    const startedSaving = new Promise<void>(resolve => { started = resolve; });
    spyOn(plugin, "saveData").mockImplementationOnce(async data => {
        started();
        await saving;
        saved = structuredClone(data);
    });

    const first = plugin.settings.update(current => ({
        [key]: [...current[key], "first"],
    }));
    await startedSaving;
    const second = plugin.settings.update(current => ({
        [key]: [...current[key], "second"],
    }));
    const removing = plugin.settings.update(current => ({
        [key]: current[key].filter(value => value !== "remove"),
    }));
    expect(plugin.settings.options[key]).toEqual(["keep", "remove"]);
    finish();
    await Promise.all([first, second, removing]);

    expect(saved![key]).toEqual(["keep", "first", "second"]);
    expect(plugin.settings.options[key]).toEqual(saved![key]);

});

test("failed acknowledgment saves retry without losing edits", async () => {
    let fail = true;
    spyOn(plugin, "saveData").mockImplementation(async data => {
        const options = data as LTOptions;
        if (fail && options.dictionary.includes("word") && !options.pendingDictEdits.length) {
            fail = false;
            throw new Error("disk unavailable");
        }
        saved = structuredClone(options);
    });
    await plugin.settings.update({ dictionary: ["word"], syncDictionary: true });
    await dictionaryTask().ensure();
    expect(saved!.pendingDictEdits).toHaveLength(1);
    dictionaryTask().retry();
    await dictionaryTask().ensure();
    expect(saved!.pendingDictEdits).toEqual([]);
    expect(saved!.dictionary).toEqual(["word"]);
});

test.each([addWord, deleteWord])("mutations do not use synthetic timeouts", async mutate => {
    const obsidian = await import("obsidian");
    spyOn(obsidian, "requestUrl").mockReturnValue(Promise.resolve({
        status: 200, json: { added: true, deleted: true },
    } as RequestUrlResponse) as ReturnType<typeof obsidian.requestUrl>);
    expect(await mutate(plugin.settings.options, "key", "word")).toBeTrue();
    expect(window.setTimeout).not.toHaveBeenCalled();
});
