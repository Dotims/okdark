/** A host in one line. A long one is cut at the start, because its end says whose site it is. */
export function HostLine({ host }: { host: string }) {
  return (
    <span className="host" title={host}>
      <bdi>{host}</bdi>
    </span>
  );
}
