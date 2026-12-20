import LegalDoc from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

export default function PrivacyPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
