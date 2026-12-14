import { notFound } from "next/navigation";
import { Studio } from "../../components/studio";

const routes = ["home", "about", "services", "portfolio", "gifts", "contact", "booking", "checkout", "account", "admin"];

export default async function Page({ params }: { params: Promise<{ page?: string[] }> }) {
  const { page = [] } = await params;
  const route = page[0] ?? "home";
  if (page.length > 1 || !routes.includes(route)) notFound();
  return <Studio route={route} />;
}
