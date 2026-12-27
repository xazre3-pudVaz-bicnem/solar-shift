import { ProseTable } from "@/components/ui/ProseTable";
import type { SimulationResult } from "@/lib/subsidy-calc";
import { Phrase } from "@/components/ui/Phrase";

/**
 * シミュレーターと同じ計算（lib/subsidy-calc.ts）で出した想定助成額を、制度ごとに1行ずつ並べる表。
 * サービスページの「費用と補助金の目安」で使う。区と都の金額は別々の行にし、合算した行は作らない。
 */
export function SubsidyExampleTable({ result, label }: { result: SimulationResult; label: string }) {
  return (
    <ProseTable label={label} cards={["制度・メニュー", "計算式", "想定額"]}>
      <thead>
        <tr>
          <th>自治体</th>
          <th><Phrase>制度・メニュー</Phrase></th>
          <th>計算式</th>
          <th>想定額</th>
        </tr>
      </thead>
      <tbody>
        {result.areas.flatMap((a) =>
          a.lines.map((l) => (
            <tr key={l.subsidy.id}>
              <td>{a.label}</td>
              <th scope="row">{l.subsidy.name}</th>
              <td>{l.skippedReason ?? l.formula}</td>
              <td>
                {l.amount === null ? "—" : `${l.amount.toLocaleString("ja-JP")}円`}
                {l.isCapOnly ? "（上限額）" : ""}
              </td>
            </tr>
          )),
        )}
      </tbody>
    </ProseTable>
  );
}
