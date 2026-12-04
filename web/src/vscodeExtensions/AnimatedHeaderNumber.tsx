// The only importer of @number-flow/react: SessionHeaderItems loads this module lazily, so
// the library is fetched only once an extension gives a header item a `number`.
import NumberFlow from "@number-flow/react";
import type { SessionHeaderNumberSnapshot } from "./sessionHeaderItems";

export default function AnimatedHeaderNumber({
  number,
  animated,
}: {
  number: SessionHeaderNumberSnapshot;
  animated: boolean;
}) {
  return (
    <NumberFlow
      value={number.value}
      format={number.format}
      prefix={number.prefix}
      suffix={number.suffix}
      animated={animated}
      // The item's text is its label; NumberFlow's own would read the value twice.
      aria-hidden
    />
  );
}
