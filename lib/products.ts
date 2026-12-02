export type Product = { code: string; name: string; price: number; description: string };
export const PRODUCTS: Product[] = [
  { code: "44444", name: "RSS 44444", price: 15000, description: "4B Food • 4B Stone • 4B Wood • 4B Ore • 4B Gold" },
  { code: "44442", name: "RSS 44442", price: 13000, description: "Paket resource 44442" },
  { code: "44440", name: "RSS 44440", price: 9000, description: "Paket resource 44440" },
  { code: "22222", name: "RSS 22222", price: 12000, description: "Paket resource 22222" },
  { code: "22221", name: "RSS 22221", price: 10000, description: "Paket resource 22221" },
  { code: "22220", name: "RSS 22220", price: 5000, description: "Paket resource 22220" },
  { code: "11111", name: "RSS 11111", price: 5000, description: "Paket resource 11111" },
  { code: "11110", name: "RSS 11110", price: 4000, description: "Paket resource 11110" },
  { code: "4B", name: "4B Food", price: 3500, description: "4.000.000.000 Food saja" }
];
export const formatIDR = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
