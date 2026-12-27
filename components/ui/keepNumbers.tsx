import { Children, Fragment, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { splitNumbers } from "@/lib/table-cards";

/** 表の中の数と単位（「40万円」「2分の1」「2026年」）を、途中で折り返さない塊にする。表・行・ますの中までたどる（自作の部品の中には入らない）。画面側の部品からも使える */
export function keepNumbers(node: ReactNode): ReactNode {
  if (typeof node === "string") {
    const parts = splitNumbers(node);
    if (parts.length === 1) return node;
    return parts.map((part, i) =>
      i % 2 ? (
        <span key={i} className="whitespace-nowrap">
          {part}
        </span>
      ) : (
        part
      ),
    );
  }
  if (Array.isArray(node)) return Children.map(node, keepNumbers);
  if (isValidElement(node) && (typeof node.type === "string" || node.type === Fragment)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    return el.props.children === undefined ? el : cloneElement(el, undefined, keepNumbers(el.props.children));
  }
  return node;
}
