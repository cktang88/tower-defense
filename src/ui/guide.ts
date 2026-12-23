// The Field Guide is a download of its own (its pages, drawings and search are 40 kB): the title does not wait for it. It
// comes in quietly once the title stands, and at once when somebody asks for it first. This is all the rest of the game knows of it.
import type { Game } from '../game/game';
import type { Book } from './book';

export class Guide {
  private book: Book | null = null;
  private pageFor: ((tip: string) => string | undefined) | null = null;
  private coming: Promise<void> | null = null;
  onHome: (id: string) => void = () => {};
  /** it could not be fetched, when somebody asked for it */ onFail: () => void = () => {};
  constructor(private readonly root: HTMLElement, private readonly game: () => Game) {}

  get open(): boolean { return this.book?.open ?? false; }
  load(): Promise<void> {
    return this.coming ??= Promise.all([import('./book'), import('./book-pages')]).then(([b, p]) => {
      this.book = new b.Book(this.root, this.game); this.book.onHome = (id) => this.onHome(id); this.pageFor = p.tipPage;
    }).catch((e) => { this.coming = null; throw e; }); // the next click tries again
  }
  show(id = ''): void { if (this.book) this.book.show(id); else this.load().then(() => this.book!.show(id), () => this.onFail()); }
  /** the page a tooltip leads to; none until the guide is here */
  pageOf(tip: string): string | undefined { return this.pageFor?.(tip); }
}
