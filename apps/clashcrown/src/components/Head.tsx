import { Children, isValidElement, type ReactNode } from "react";
import { useDocumentHead, type DocumentMeta } from "@/lib/documentHead";

type HeadProps = { children: ReactNode };
type HeadElementProps = {
  children?: ReactNode;
  name?: string;
  property?: string;
  content?: string;
  rel?: string;
  href?: string;
};

function textContent(value: ReactNode): string {
  return Children.toArray(value).filter((item): item is string | number => (
    typeof item === "string" || typeof item === "number"
  )).join("");
}

/**
 * Next.js-style `<Head>` shim for legacy-frame pages. Network Shell routes call
 * `useDocumentHead` directly; this only translates the `<title>`, `<meta>` and
 * canonical `<link>` children into that hook. Retires with the last legacy page.
 */
export default function Head({ children }: HeadProps) {
  let title: string | undefined;
  const meta: DocumentMeta[] = [];
  let canonical: string | undefined;

  for (const child of Children.toArray(children)) {
    if (!isValidElement<HeadElementProps>(child)) continue;
    if (child.type === "title") title = textContent(child.props.children);
    if (child.type === "link" && child.props.rel === "canonical" && child.props.href) canonical = child.props.href;
    if (child.type !== "meta" || typeof child.props.content !== "string") continue;
    if (child.props.name) meta.push({ attribute: "name", key: child.props.name, content: child.props.content });
    if (child.props.property) meta.push({ attribute: "property", key: child.props.property, content: child.props.content });
  }

  useDocumentHead({ title, meta, canonical });
  return null;
}
