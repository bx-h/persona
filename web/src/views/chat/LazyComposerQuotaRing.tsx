import { Suspense, type ComponentProps } from "react";
import { lazyPage } from "../../lib/lazy-page";

const Ring = lazyPage(() => import("./ComposerQuotaRing").then((m) => m.ComposerQuotaRing));

export function LazyComposerQuotaRing(props: ComponentProps<typeof Ring>) {
  return (
    <Suspense fallback={<span aria-hidden="true" className="h-7 w-16 shrink-0" />}>
      <Ring {...props} />
    </Suspense>
  );
}
