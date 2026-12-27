import { languageCheck } from "@/lib/domain/language";
import { cannedReplies } from "@/lib/services/questions";
import { Head } from "@/components/ui";

export default async function Replies() {
  const list = await cannedReplies();
  return (
    <>
      <Head title="Replies" sub="Canned replies in two tones. Each one passes the language check; that is tested. They still need a legal review before real use, and the amount of the platform fee is left out until it is confirmed." />
      {list.map((r) => {
        const ok = !languageCheck(r.informal).length && !languageCheck(r.business).length;
        return (
          <div className="card" key={r.id}>
            <div className="row" style={{ justifyContent: "space-between" }}><h2 style={{ margin: 0 }}>{r.title}</h2><span><span className="tag">{r.topic}</span> {ok ? <span className="tag green">Language check passed</span> : <span className="tag red">Language check fails</span>}</span></div>
            <div className="grid g2" style={{ marginTop: 8 }}>
              <div><h3>Informal (freelancers)</h3><p className="small">{r.informal}</p></div>
              <div><h3>Business (institutions)</h3><p className="small">{r.business}</p></div>
            </div>
          </div>
        );
      })}
    </>
  );
}
