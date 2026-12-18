import { OwnersTableClient } from "@/components/OwnersTableClient";

export default function AllAccessPage() {
  return (
    <OwnersTableClient
      filter="all"
      accessFocused={true}
      title="Daftar Akses"
      subtitle="Seluruh ID Akses Owner yang diterbitkan oleh sistem SUPPORTDEHAN."
    />
  );
}
