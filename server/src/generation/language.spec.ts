import { ENGLISH_REMINDER, ENGLISH_SHARE, SAME_LANGUAGE_REMINDER, englishShare, languageReminder } from './language.ts';

const ENGLISH =
  'Cellular respiration is the process by which cells break down glucose to release energy. It takes place in ' +
  'the cytoplasm and in the mitochondria. The first stage, glycolysis, splits one molecule of glucose into two ' +
  'molecules of pyruvate. Most of the ATP is made later, by oxidative phosphorylation, which uses the energy ' +
  'stored in NADH and FADH2 to pump protons across the inner membrane.';

// The same text in the two languages the models drifted into.
const NORWEGIAN =
  'Cellulær respirasjon er prosessen der cellene bryter ned glukose for å frigjøre energi. Den foregår i ' +
  'cytoplasmaet og i mitokondriene. Det første trinnet, glykolysen, deler ett glukosemolekyl i to ' +
  'pyruvatmolekyler. Det meste av ATP lages senere, ved oksidativ fosforylering, som bruker energien ' +
  'lagret i NADH og FADH2 til å pumpe protoner over den indre membranen.';
const GERMAN =
  'Die Zellatmung ist der Vorgang, bei dem Zellen Glukose abbauen, um Energie freizusetzen. Sie findet im ' +
  'Zytoplasma und in den Mitochondrien statt. Die erste Stufe, die Glykolyse, spaltet ein Glukosemolekül in ' +
  'zwei Pyruvatmoleküle. Das meiste ATP entsteht später durch oxidative Phosphorylierung, die die in NADH und ' +
  'FADH2 gespeicherte Energie nutzt, um Protonen über die innere Membran zu pumpen.';

describe('languageReminder', () => {
  it('names English when the excerpts are English', () => {
    expect(englishShare(ENGLISH)).toBeGreaterThan(0.25);
    expect(languageReminder([ENGLISH, ENGLISH])).toBe(ENGLISH_REMINDER);
  });

  it('keeps the general reminder for other languages', () => {
    for (const text of [NORWEGIAN, GERMAN]) {
      expect(englishShare(text)).toBeLessThan(ENGLISH_SHARE / 2); // far from the line
      expect(languageReminder([text])).toBe(SAME_LANGUAGE_REMINDER);
    }
  });

  it('does not guess from a few words', () => {
    expect(englishShare('ATP synthase in the mitochondria')).toBeNull();
    expect(languageReminder(['ATP synthase in the mitochondria'])).toBe(SAME_LANGUAGE_REMINDER);
  });
});
