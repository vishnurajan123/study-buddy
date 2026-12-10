import { DOCX_TYPE, TEXT_TYPE, baseType, detectDocumentType, looksLikeUtf8Text, titleFromFileName } from './upload.ts';

describe('detectDocumentType', () => {
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);

  it('accepts a ZIP named .docx as DOCX', () => {
    expect(detectDocumentType(zip, { originalname: 'Week 3.DOCX' })).toBe(DOCX_TYPE);
  });

  it('rejects a ZIP with another name (could be XLSX, JAR, ...)', () => {
    expect(detectDocumentType(zip, { originalname: 'notes.zip' })).toBeUndefined();
  });

  it('rejects a .docx name without the ZIP signature', () => {
    expect(detectDocumentType(Buffer.from('MZ fake word file'), { originalname: 'notes.docx' })).toBeUndefined();
  });

  it('accepts UTF-8 text named .txt', () => {
    expect(detectDocumentType(Buffer.from('Entropy: déjà vu, 熵'), { originalname: 'notes.txt' })).toBe(TEXT_TYPE);
  });

  it('rejects binary content named .txt', () => {
    expect(detectDocumentType(Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]), { originalname: 'setup.txt' })).toBeUndefined();
  });
});

describe('looksLikeUtf8Text', () => {
  it('accepts a sample cut in the middle of a multi-byte character', () => {
    const text = Buffer.from('abc 熵'); // 熵 is 3 bytes in UTF-8
    expect(looksLikeUtf8Text(text.subarray(0, text.length - 1))).toBe(true);
  });

  it('rejects invalid UTF-8 (Latin-1 bytes)', () => {
    expect(looksLikeUtf8Text(Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x6e, 0x6f, 0x69, 0x72]))).toBe(false);
  });
});

describe('helpers', () => {
  it('baseType drops parameters and lowercases', () => {
    expect(baseType('Text/Plain; charset=utf-8')).toBe('text/plain');
  });

  it('titleFromFileName keeps the name, drops any path', () => {
    expect(titleFromFileName('C:\\Users\\me\\Thermo_Lecture_05.pdf')).toBe('Thermo_Lecture_05.pdf');
    expect(titleFromFileName('   ')).toBe('Untitled');
  });
});
