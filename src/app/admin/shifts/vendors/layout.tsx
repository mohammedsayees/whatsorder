import { RedrawAfterNavigation } from "@/components/admin/RedrawAfterNavigation";

export default function VendorsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RedrawAfterNavigation />
      {children}
    </>
  );
}
