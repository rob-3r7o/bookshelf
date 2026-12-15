// Port of lib/resources/repository.dart, plus the data-writing parts of
// lib/logic/cubit/book_cubit.dart that have no repository equivalent in Dart.
//
// The only data API for screens and importers. Every write holds the library lock
// (`bookshelf:library`), so it never interleaves with a restore, export or cover cleanup.
// Covers (P1-1b) and change notifications (P1-1c) are added on top of this.
import { withLibraryLock, type Library } from '../core/helpers/backup/backup-general';
import type { BookFormat } from '../core/constants/enums/book-format';
import { DatabaseController } from '../database/database-controler';
import type { Book } from '../model/book';

export class Repository {
  private readonly dbController: DatabaseController;

  constructor(lib: Pick<Library, 'db'>) {
    this.dbController = new DatabaseController(lib.db);
  }

  private write<T>(fn: (c: DatabaseController) => Promise<T>): Promise<T> {
    return withLibraryLock(() => fn(this.dbController));
  }

  // Reads (no lock).
  getAllNotDeletedBooks = () => this.dbController.getAllNotDeletedBooks();
  getAllBooks = () => this.dbController.getAllBooks();
  getBooks = (status: number) => this.dbController.getBooks(status);
  searchBooks = (query: string) => this.dbController.searchBooks(query);
  countBooks = (status: number) => this.dbController.countBooks(status);
  getBook = (id: number) => this.dbController.getBook(id);
  getDeletedBooks = () => this.dbController.getDeletedBooks();
  getDatabaseVersion = () => this.dbController.getDatabaseVersion();
  getBooksWithSameTag = (tag: string) => this.dbController.getBooksWithSameTag(tag);
  getBooksWithSameAuthor = (author: string) => this.dbController.getBooksWithSameAuthor(author);
  getBooksWithSamePublisher = (publisher: string) =>
    this.dbController.getBooksWithSamePublisher(publisher);

  // Writes from repository.dart (locked).
  insertBook = (book: Book) => this.write((c) => c.createBook(book));
  insertBooks = (books: Book[]) => this.write((c) => c.createBooks(books));
  updateBook = (book: Book) => this.write((c) => c.updateBook(book));
  deleteBook = (id: number) => this.write((c) => c.deleteBook(id));
  deleteBooks = (ids: Set<number>) => this.write((c) => c.deleteBooks(ids));
  removeAllBooks = () => this.write((c) => c.removeAllBooks());
  bulkUpdateBookFormat = (ids: Set<number>, bookFormat: BookFormat) =>
    this.write((c) => c.bulkUpdateBookFormat(ids, bookFormat));
  bulkUpdateBookAuthor = (ids: Set<number>, author: string) =>
    this.write((c) => c.bulkUpdateBookAuthor(ids, author));

  /**
   * `BookCubit.importAdditionalBooks`: insert every book, return the new ids. Dart inserts one by
   * one; here it is one transaction (all or nothing) under one lock.
   */
  importAdditionalBooks = (books: Book[]) => this.write((c) => c.createBooks(books));
}
