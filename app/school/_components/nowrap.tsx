// Keeps a school year such as 2027–28 on one line, so a heading never breaks
// after the dash.
export function KeepYears({ text }: { text: string }) {
    return (
        <>
            {text.split(/(\d{4}–\d{2})/).map((part, i) =>
                i % 2 === 1 ? (
                    <span key={i} style={{ whiteSpace: 'nowrap' }}>
                        {part}
                    </span>
                ) : (
                    part
                ),
            )}
        </>
    );
}
