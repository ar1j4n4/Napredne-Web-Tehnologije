/** Pure sequence fence: requests started before a mutation/unmount cannot commit state. */
export class LatestRequest {
  private epoch = 0;
  begin(): () => boolean {
    const current = ++this.epoch;
    return () => this.epoch === current;
  }
  invalidate(): void {
    this.epoch++;
  }
}
