import Link from "next/link";
import { Head } from "@/components/ui";

export default function NotFoundPage() {
  return <><Head title="Not found" sub="This page or question does not exist, or is not available for this role." /><p><Link href="/">Back to Today</Link></p></>;
}
