export type LintClass = "lt-minor" | "lt-style" | "lt-major";

// Assign a CSS class based on a rule's category ID
export function lintClass(categoryId: string, ruleId: string): LintClass {
    // Newer form of spelling errors (probably using LLMs in the backend)
    if (
        ruleId.includes("SPELLING") ||
        (ruleId.startsWith("QB_NEW_EN_") && ruleId.includes("ORTHOGRAPHY"))
    ) {
        return "lt-major";
    }

    switch (categoryId) {
        case "COLLOQUIALISMS":
        case "REDUNDANCY":
        case "STYLE":
        case "SYNONYMS":
            return "lt-style";
        case "TYPOS":
            return "lt-major";
        default:
            return "lt-minor";
    }
}

/** Elements of `a` followed by the elements only in `b` */
export function setUnion<T>(a: Iterable<T>, b: Iterable<T>): Set<T> {
    return new Set([...a, ...b]);
}

/** Like `setUnion`, but returns an array */
export function arrayUnion<T>(a: Iterable<T>, b: Iterable<T>): T[] {
    return [...setUnion(a, b)];
}

export function isWord(text: string): boolean {
    return /^(?=.*\p{L})[\P{P}_-](?:\S*[\P{P}_-])?$/u.test(text.trim());
}

/** Whether this is a single-word lint, as typos cannot be distinguished reliably */
export function canAddToDictionary(match: { text: string; categoryId: string }): boolean {
    return match.categoryId !== "SYNONYMS" && isWord(match.text);
}

export function cmpLocale(a: string, b: string): number {
    return a.localeCompare(b);
}

export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
