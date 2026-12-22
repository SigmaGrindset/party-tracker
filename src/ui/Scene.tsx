/** The twilight castle behind every screen. */
export function Scene() {
  return (
    <div className="scene" aria-hidden="true">
      <picture>
        <source media="(max-aspect-ratio:4/5)" srcSet="/scene/twilight-tall.webp" />
        {/* next/image would use up its own free quota for two pictures that are already small. */}
        <img src="/scene/twilight-wide.webp" alt="" fetchPriority="high" />
      </picture>
      <i className="fog" />
      <i className="read" />
      <i className="veil" />
    </div>
  );
}
