// TAFSD-888: how a person's name is shown.
//
// Many names are stored in capitals ("MUHAMMAD HASSAN"), which read as
// shouting and take more room than the same name in name case. A name with no
// lower-case letter is put into name case; a name someone typed in mixed case
// is shown exactly as typed. The joining words of Urdu and Arabic names stay
// lower case after the first word: "SHUJA UR RAHMAN" → "Shuja ur Rahman".

const JOINING_WORDS = new Set(["ur", "ul", "ud", "un", "us", "bin", "binte", "bint"]);

export function personName(name: string): string {
    if (/[a-z]/.test(name)) return name;
    return name
        .toLowerCase()
        .split(" ")
        .map((word, i) =>
            i > 0 && JOINING_WORDS.has(word)
                ? word
                : word.replace(/(^|[-'.])([a-z])/g, (_, sep: string, c: string) => sep + c.toUpperCase()),
        )
        .join(" ");
}
