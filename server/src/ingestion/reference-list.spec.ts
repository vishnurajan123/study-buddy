import { isReferenceList, referenceMarkers } from './reference-list.ts';

// Shaped like the eval PDFs' reference pages (Wikipedia prints).
const REFERENCES = [
  '16. Bryant DA, Frigaard NU (November 2006). "Prokaryotic photosynthesis and phototrophy illuminated". Trends in Microbiology. 14 (11): 488-496. doi:10.1016/j.tim.2006.09.001 (https://doi.org/10.1016%2Fj.tim.2006.09.001). PMID 16997562 (https://pubmed.ncbi.nlm.nih.gov/16997562).',
  '17. Reece J, Urry L, Cain M (2011). Biology (International ed.). Upper Saddle River, NJ: Pearson Education. pp. 235, 244. ISBN 978-0-321-73975-9. Archived from the original on 2019-04-19. Retrieved 2025-08-03.',
  '18. Hohmann-Marriott MF, Blankenship RE, et al. (2011). "Evolution of photosynthesis". Annual Review of Plant Biology. 62: 515-548. Bibcode:2011ARPB...62..515H. S2CID 26402108.',
].join(' ');

const STUDY = [
  'Glycolysis is the first stage of cellular respiration. It takes place in the cytoplasm and splits one',
  'molecule of glucose into two molecules of pyruvate, giving a net gain of two ATP and two NADH. The',
  'enzyme phosphofructokinase controls the rate of the pathway: high levels of ATP inhibit it, which is',
  'an example of feedback inhibition. In 1940 the full pathway was worked out, mostly by Embden and',
  'Meyerhof, which is why it is also called the Embden-Meyerhof pathway [12]. Without oxygen, pyruvate',
  'is turned into lactate or ethanol, so that NAD+ is made again and glycolysis can go on.',
].join(' ');

describe('isReferenceList', () => {
  it('spots a reference list', () => {
    expect(referenceMarkers(REFERENCES)).toBe(15); // 25 per 1,000 characters, like the eval PDFs
    expect(isReferenceList(REFERENCES)).toBe(true);
  });

  it('leaves study text alone, inline citation numbers and a year included', () => {
    expect(isReferenceList(STUDY)).toBe(false);
  });

  it('keeps a study chunk that ends with the first references (mostly study text)', () => {
    const tail = 'References 1. Smith J (2001). "Cells". doi:10.1016/j.cell.2001.01.001. PMID 1234567.';
    expect(referenceMarkers(tail)).toBe(4); // (2001), doi, the DOI itself, PMID
    expect(isReferenceList(`${STUDY} ${STUDY} ${STUDY} ${tail}`)).toBe(false); // 4 in ~1,900 chars
  });

  it('does not flag a short note that names one or two sources', () => {
    expect(isReferenceList('Krebs (1937) found the cycle; see Smith et al.')).toBe(false); // 2 markers
  });
});
