// TAFSD-888: names stored in capitals show in name case. `npm run test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { personName } from "./person-name.ts";

test("a name in capitals is put into name case", () => {
    assert.equal(personName("MUHAMMAD HASSAN"), "Muhammad Hassan");
    assert.equal(personName("AYESHA KHAN"), "Ayesha Khan");
});

test("joining words stay lower case after the first word", () => {
    assert.equal(personName("SHUJA UR RAHMAN"), "Shuja ur Rahman");
    assert.equal(personName("ZIA UD DIN"), "Zia ud Din");
    assert.equal(personName("AHMED BIN SALEEM"), "Ahmed bin Saleem");
    assert.equal(personName("UL HAQ"), "Ul Haq");
});

test("initials, hyphens and apostrophes keep their capitals", () => {
    assert.equal(personName("S.M. SHUJA"), "S.M. Shuja");
    assert.equal(personName("ABDUL-RAHMAN"), "Abdul-Rahman");
    assert.equal(personName("D'SOUZA"), "D'Souza");
});

test("a name typed in mixed case is left as typed", () => {
    assert.equal(personName("Shuja ur Rahman"), "Shuja ur Rahman");
    assert.equal(personName("McDonald"), "McDonald");
    assert.equal(personName("admin"), "admin");
});

test("empty and extra spaces are kept", () => {
    assert.equal(personName(""), "");
    assert.equal(personName("ALI  RAZA"), "Ali  Raza");
});
