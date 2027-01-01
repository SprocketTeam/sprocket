import { ALL_PERMISSIONS, PERMISSION_INFO, RUNTIME_PERMISSIONS } from "@sprocket/lang";

const RISK = { low: "Low", medium: "Medium", high: "High" };

/** Every core permission, as the studio's review dialog describes it. */
export function PermissionTable({ runtime }: { runtime: boolean }) {
  const rows = ALL_PERMISSIONS.filter((p) => RUNTIME_PERMISSIONS.includes(p) === runtime);
  return (
    <table>
      <thead>
        <tr>
          <th>Permission</th>
          <th>What the review says</th>
          <th>Risk</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p}>
            <td>
              <code>{p}</code>
            </td>
            <td>{PERMISSION_INFO[p].detail}</td>
            <td>{RISK[PERMISSION_INFO[p].risk]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
