import { requireAdmin } from "@/lib/admin/auth";
import CategoryImagesAdmin from "./CategoryImagesAdmin";

export default async function CategoryImagesPage() {
  await requireAdmin();
  return <CategoryImagesAdmin />;
}
