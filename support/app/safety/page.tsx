import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { restrictedQuestions } from "@/lib/services/questions";
import { Head, QuestionRows } from "@/components/ui";

export default async function Safety() {
  const me = await currentUser();
  if (!can(me.role, "safety")) return <><Head title="Safety and fraud" /><p className="locked">This list is not available for this role.</p></>;
  return (
    <>
      <Head title="Safety and fraud" sub="Restricted list: always red, never in the inbox, in search or in an export, no AI. Opening the list or a question on it is recorded. A second person who may open it still has to be appointed." />
      <QuestionRows questions={await restrictedQuestions(me)} empty="Nothing on the restricted list." />
    </>
  );
}
