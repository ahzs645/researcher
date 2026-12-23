// Something the author can act on, in words fit to show.
export class WordReviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WordReviewError';
  }
}
