export function juniorTabulationFilename(level: string, name: string, year: string) {
    if (!/^JR-(I{1,3}|IV|V)$/i.test(level) ||
        !/^(FIRST UNIT ASSESSMENTS|CONCEPTUAL EVALUATIONS|FIRST SEMESTER ASSESSMENTS)$/i.test(name)) return null;
    return `TAFS - ${level} - ${name} - ${year} - Tabulation.pdf`.replace(/[\\/:*?"<>|]/g, "-");
}
