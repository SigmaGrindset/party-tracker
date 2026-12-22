/** One of the pictures from Sprites. */
export const Icon = ({ name, className }: { name: string; className?: string }) => (
  <svg className={className} aria-hidden="true">
    <use href={`#${name}`} />
  </svg>
);
