import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { dayOf, ownBooksOf, sameReader } from '../../../src/logic/discover/own-books';
import type { Book } from '../../../src/model/book';
import { ownBook, readerWith } from '../../helpers/discover-reader';
