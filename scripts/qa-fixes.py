from pathlib import Path

p = Path("/workspace/approvaldesk/amplify/shared/policy.ts")
s = p.read_text()
old = "Policy #P-04: "
if old not in s:
    raise SystemExit("policy phrase missing")
p.write_text(s.replace(old, "", 1))

ui = Path("/workspace/approvaldesk/src/components/ApprovalDeskApp.tsx")
u = ui.read_text()
u = u.replace(
    '<td className="removed">{line.before}</td>\n                            <td className="added">{line.after}</td>',
    '<td className={line.before !== line.after ? "removed" : ""}>{line.before}</td>\n                            <td className={line.before !== line.after ? "added" : ""}>{line.after}</td>',
)
ui.write_text(u)

css = Path("/workspace/approvaldesk/src/app/globals.css")
c = css.read_text()
c = c.replace(
    ".story-metrics { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }",
    ".story-metrics { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }\n.queue-head { flex-wrap: wrap; }",
)
c = c.replace(
    ".story-metrics { overflow-x: auto; flex-wrap: nowrap; width: 100%; }",
    ".story-metrics { overflow-x: visible; flex-wrap: wrap; width: 100%; justify-content: flex-start; }",
)
css.write_text(c)
print("patched")
