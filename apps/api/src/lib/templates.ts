export interface Template { unit: string; steps: [string, string][]; products: { name: string; nameEn: string; steps: string[]; sizes?: string[] }[] }
type T = { name: string; nameEn: string; data: Template };
const t = (name: string, nameEn: string, unit: string, steps: string, products: [string, string, string, string?][]): T => {
  const list = steps.split(", ").map((s) => s.split("/") as [string, string]);
  return { name, nameEn, data: { unit, steps: list, products: products.map(([n, e, s, z]) => ({ name: n, nameEn: e, steps: s === "*" ? list.map((x) => x[0]) : s.split(","), sizes: z?.split(",") ?? [] })) } };
};
export const TEMPLATES: Record<string, T> = {
  sewing: t("সেলাই / সাব-কন্ট্রাক্ট", "Sewing / subcontract", "পিস", "কাটিং/Cutting, সেলাই/Sewing, ওভারলক/Overlock, বোতাম ও ঘর/Buttoning, আয়রন/Ironing, প্যাকিং/Packing", [["পোলো শার্ট", "Polo shirt", "*", "S,M,L,XL"], ["টি-শার্ট", "T-shirt", "কাটিং,সেলাই,ওভারলক,আয়রন,প্যাকিং", "S,M,L,XL"]]),
  shoe: t("জুতা ও চামড়া", "Shoes & leather", "জোড়া", "কাটিং/Cutting, আপার সেলাই/Upper stitching, লাস্টিং/Lasting, সোল লাগানো/Sole fixing, ফিনিশিং/Finishing, প্যাকিং/Packing", [["পুরুষের স্যান্ডেল", "Men's sandal", "*", "39,40,41,42,43"], ["লেডিস জুতা", "Ladies' shoe", "*", "36,37,38,39"]]),
  bag: t("ব্যাগ", "Bags", "পিস", "কাটিং/Cutting, প্রিন্ট/Printing, সেলাই/Sewing, চেইন লাগানো/Zipper, ফিনিশিং/Finishing, প্যাকিং/Packing", [["স্কুল ব্যাগ", "School bag", "*"], ["অফিস ব্যাগ", "Office bag", "কাটিং,সেলাই,চেইন লাগানো,ফিনিশিং,প্যাকিং"]]),
  bakery: t("বেকারি ও খাদ্য", "Bakery & food", "প্যাকেট", "খামির/Dough, ছাঁচ/Shaping, বেকিং/Baking, ঠান্ডা ও কাটা/Cooling & slicing, প্যাকিং/Packing", [["পাউরুটি", "Bread", "*"], ["বিস্কুট", "Biscuit", "খামির,ছাঁচ,বেকিং,প্যাকিং"]]),
  plastic: t("প্লাস্টিক", "Plastics", "পিস", "মোল্ডিং/Moulding, ছাঁটাই/Trimming, জোড়া/Assembly, প্যাকিং/Packing", [["মগ", "Mug", "মোল্ডিং,ছাঁটাই,প্যাকিং"], ["বালতি", "Bucket", "*"]]),
  engineering: t("লাইট ইঞ্জিনিয়ারিং", "Light engineering", "পিস", "কাটিং/Cutting, লেদ/Lathe, ড্রিল/Drilling, ওয়েল্ডিং/Welding, পলিশ/Polishing, রং/Painting", [["বুশ", "Bush", "কাটিং,লেদ,ড্রিল,পলিশ"], ["গ্রিলের ফ্রেম", "Grille frame", "কাটিং,ওয়েল্ডিং,পলিশ,রং"]]),
  furniture: t("ফার্নিচার", "Furniture", "পিস", "কাঠ কাটা/Wood cutting, রান্দা/Planing, জোড়া/Joinery, পালিশ/Polishing, গদি/Upholstery, ফিনিশিং/Finishing", [["চেয়ার", "Chair", "*"], ["টেবিল", "Table", "কাঠ কাটা,রান্দা,জোড়া,পালিশ,ফিনিশিং"]]),
  printing: t("প্রিন্টিং ও প্যাকেজিং", "Printing & packaging", "পিস", "প্রিন্ট/Printing, লেমিনেশন/Lamination, ডাই কাটিং/Die cutting, পেস্টিং/Pasting, বান্ডিল/Bundling", [["প্যাকেট বক্স", "Carton box", "*"], ["লিফলেট", "Leaflet", "প্রিন্ট,বান্ডিল"]]),
  embroidery: t("এমব্রয়ডারি", "Embroidery", "পিস", "ডিজাইন সেট/Design setup, এমব্রয়ডারি/Embroidery, সুতা কাটা/Thread trimming, চেকিং/Checking, প্যাকিং/Packing", [["পাঞ্জাবির গলা", "Panjabi neck", "*"], ["শাড়ির পাড়", "Sari border", "*"]]),
  handloom: t("তাঁত ও হস্তশিল্প", "Handloom & crafts", "পিস", "সুতা রং/Yarn dyeing, টানা/Warping, বোনা/Weaving, ফিনিশিং/Finishing, ভাঁজ ও প্যাকিং/Folding & packing", [["তাঁতের শাড়ি", "Handloom sari", "*"], ["গামছা", "Gamcha", "সুতা রং,টানা,বোনা,ভাঁজ ও প্যাকিং"]]),
};
