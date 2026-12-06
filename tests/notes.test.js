/* Automatic checks for learnings: saving, editing, deleting, searching and repairing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';

const TODAY = '2026-12-06';
const mk = (over = {}, id = 'book-1') => C.createBook(
  { title: 'Meditations', author: 'Marcus Aurelius', totalPages: 300, dailyTarget: 20, startDate: '2026-12-01', ...over },
  { today: TODAY, id, now: 1 },
);
const add = (b, text, id, now, page = '') => C.addNote(b, { text, page }, { id, today: TODAY, now });

test('new books start with no learnings', () => {
  assert.deepEqual(mk().notes, []);
});

test('addNote keeps paragraphs and tidies the edges', () => {
  const b = add(mk(), '  Line 1\r\n\r\nLine 2  ', 'n1', 100);
  assert.equal(b.notes.length, 1);
  assert.deepEqual(b.notes[0], { id: 'n1', text: 'Line 1\n\nLine 2', page: null, date: TODAY, createdAt: 100, updatedAt: 100 });
  assert.equal(b.updatedAt, 100);
});

test('addNote has no length limit and removes only invisible characters', () => {
  const long = `${'x'.repeat(200000)}\n${'y'.repeat(1000)}`;
  assert.equal(add(mk(), long, 'n1', 1).notes[0].text, long);
  assert.equal(add(mk(), 'a\u0000b\tc', 'n2', 1).notes[0].text, 'ab\tc');
});

test('addNote accepts an optional page and rejects bad input', () => {
  assert.equal(add(mk(), 'Idea', 'n1', 1, '42').notes[0].page, 42);
  assert.equal(add(mk(), 'Idea', 'n1', 1, ' ').notes[0].page, null);
  for (const text of ['', '   ', '\n\n', null, 5]) {
    assert.throws(() => add(mk(), text, 'n1', 1), C.ValidationError, String(text));
  }
  for (const page of ['0', '301', 'abc', 12.5, -3]) {
    assert.throws(() => add(mk(), 'Idea', 'n1', 1, page), C.ValidationError, String(page));
  }
  assert.throws(() => C.addNote(mk(), { text: 'Idea' }, { id: 'bad id', today: TODAY }), Error);
});

test('updateNote edits text and page, keeps identity and date', () => {
  const b1 = add(mk(), 'Old', 'n1', 100);
  const b2 = C.updateNote(b1, 'n1', { text: 'New thought', page: '12' }, { now: 200 });
  assert.deepEqual(b2.notes[0], { id: 'n1', text: 'New thought', page: 12, date: TODAY, createdAt: 100, updatedAt: 200 });
  assert.throws(() => C.updateNote(b1, 'missing', { text: 'x' }), C.ValidationError);
  assert.throws(() => C.updateNote(b1, 'n1', { text: '  ' }), C.ValidationError);
});

test('removeNote deletes one learning; unknown ids change nothing', () => {
  const b = add(add(mk(), 'One', 'n1', 1), 'Two', 'n2', 2);
  const after = C.removeNote(b, 'n1', { now: 3 });
  assert.deepEqual(after.notes.map((n) => n.id), ['n2']);
  assert.equal(C.removeNote(b, 'nope'), b);
});

test('learnings are shown newest first, per book and across books', () => {
  const b = add(add(add(mk(), 'first', 'n1', 100), 'third', 'n2', 300), 'second', 'n3', 200);
  assert.deepEqual(C.notesNewestFirst(b).map((n) => n.id), ['n2', 'n3', 'n1']);

  const a = add(add(mk({ title: 'A' }, 'a'), 'a-old', 'a1', 100), 'a-new', 'a2', 300);
  const c = add(mk({ title: 'C' }, 'c'), 'c-mid', 'c1', 200);
  const all = C.allNotes([a, c]);
  assert.deepEqual(all.map((x) => x.note.id), ['a2', 'c1', 'a1']);
  assert.equal(all[1].book.id, 'c');
});

test('search matches every word in the learning, title or author, any case', () => {
  const habits = add(mk({ title: 'Atomic Habits', author: 'James Clear' }, 'h'), 'Habits compound over time', 'n1', 1);
  const stoic = add(mk({ title: 'Meditations', author: 'Marcus Aurelius' }, 's'), 'Stoic calm in adversity', 'n2', 2);
  const books = [habits, stoic];
  assert.equal(C.searchNotes(books, 'habit').length, 1);
  assert.equal(C.searchNotes(books, 'HABITS time').length, 1);
  assert.equal(C.searchNotes(books, 'clear').length, 1);
  assert.equal(C.searchNotes(books, 'marcus calm').length, 1);
  assert.equal(C.searchNotes(books, 'zzz').length, 0);
  assert.equal(C.searchNotes(books, '').length, 2);
  assert.equal(C.searchNotes(books, '   ').length, 2);
  assert.deepEqual(C.searchWords('  A  b '), ['a', 'b']);
});

test('logging pages and editing a book keep learnings safe', () => {
  const b = add(add(mk(), 'Late idea', 'n1', 1, '250'), 'Early idea', 'n2', 2, '20');
  const logged = C.logPage(b, TODAY, 10, { today: TODAY });
  assert.deepEqual(logged.notes, b.notes);
  const shrunk = C.updateBook(b, { ...b, totalPages: 200 }, { today: TODAY });
  assert.equal(shrunk.notes.find((n) => n.id === 'n1').page, null);
  assert.equal(shrunk.notes.find((n) => n.id === 'n2').page, 20);
});

test('saved learnings survive loading, and damaged ones are repaired', () => {
  const good = { ...C.defaultState(), books: [add(add(mk(), 'Keep\n\nthis', 'n1', 10, '5'), 'And this', 'n2', 20)] };
  assert.deepEqual(C.sanitizeState(JSON.parse(JSON.stringify(good)), TODAY), good);

  const raw = {
    books: [{
      id: 'b', title: 'Book', totalPages: 100, dailyTarget: 10, startDate: '2026-12-01',
      notes: [
        { id: 'n1', text: 'Keep me', page: 5, date: '2026-12-02', createdAt: 10, updatedAt: 20 },
        { id: 'n1', text: 'duplicate id' },
        { id: 'bad id', text: 'bad id' },
        { id: 'n2', text: '   ' },
        { id: 'n3', text: 'Page too big', page: 999, date: 'nope' },
        null,
        'text',
      ],
    }],
  };
  const notes = C.sanitizeState(raw, TODAY).books[0].notes;
  assert.equal(notes.length, 2);
  assert.deepEqual(notes[0], { id: 'n1', text: 'Keep me', page: 5, date: '2026-12-02', createdAt: 10, updatedAt: 20 });
  assert.deepEqual(notes[1], { id: 'n3', text: 'Page too big', page: null, date: TODAY, createdAt: 0, updatedAt: 0 });

  const old = C.sanitizeState({ books: [{ id: 'o', title: 'Old book', totalPages: 50 }] }, TODAY);
  assert.deepEqual(old.books[0].notes, []);
});
