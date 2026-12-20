import LegalDoc from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

export default function TermsPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
