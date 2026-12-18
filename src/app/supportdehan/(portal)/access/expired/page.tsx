import { OwnersTableClient } from "@/components/OwnersTableClient";

export default function ExpiredAccessPage() {
  return (
    <OwnersTableClient
      filter="expired"
      accessFocused={true}
      title="Akses Kedaluwarsa &amp; Dinonaktifkan"
      subtitle="Owner yang masa aksesnya habis atau dinonaktifkan. Perpanjang atau aktifkan kembali dari sini."
    />
  );
}
