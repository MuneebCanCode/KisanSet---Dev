import PptxGenJS from "pptxgenjs";

const pptx = new PptxGenJS();
pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 inches

const slide = pptx.addSlide();

// ─── Dark gradient-like background ─────────────────────────────────────────
slide.background = { color: "050A08" };

// Decorative accent shapes (top-right glow effect)
slide.addShape(pptx.ShapeType.ellipse, {
  x: 9.5,
  y: -1.5,
  w: 5.0,
  h: 5.0,
  fill: { color: "10B981", transparency: 88 },
  line: { type: "none" },
});

slide.addShape(pptx.ShapeType.ellipse, {
  x: -2.0,
  y: 5.0,
  w: 4.5,
  h: 4.5,
  fill: { color: "8B5CF6", transparency: 90 },
  line: { type: "none" },
});

// Top accent bar
slide.addShape(pptx.ShapeType.rect, {
  x: 0.8,
  y: 0.4,
  w: 0.6,
  h: 0.08,
  fill: { color: "10B981" },
  line: { type: "none" },
});

// ─── Title Section ──────────────────────────────────────────────────────────
slide.addText("THE PROBLEM", {
  x: 0.8,
  y: 0.55,
  w: 5.0,
  h: 0.4,
  fontSize: 12,
  fontFace: "Arial",
  bold: true,
  color: "10B981",
  letterSpacing: 3,
});

slide.addText("Why 500M+ Farmers\nRemain Financially Excluded", {
  x: 0.8,
  y: 0.95,
  w: 7.5,
  h: 1.2,
  fontSize: 30,
  fontFace: "Arial",
  bold: true,
  color: "FFFFFF",
  lineSpacingMultiple: 1.2,
});

// Stat callout on the right
slide.addShape(pptx.ShapeType.roundRect, {
  x: 9.3,
  y: 0.7,
  w: 3.3,
  h: 1.4,
  fill: { color: "10B981", transparency: 85 },
  line: { color: "10B981", transparency: 60, width: 1 },
  rectRadius: 0.08,
});

slide.addText("$240B", {
  x: 9.3,
  y: 0.8,
  w: 3.3,
  h: 0.7,
  fontSize: 32,
  fontFace: "Arial",
  bold: true,
  color: "10B981",
  align: "center",
});

slide.addText("annual credit gap for\nsmallholder farmers globally", {
  x: 9.3,
  y: 1.45,
  w: 3.3,
  h: 0.6,
  fontSize: 10,
  fontFace: "Arial",
  color: "9CA3AF",
  align: "center",
  lineSpacingMultiple: 1.3,
});

// ─── Problem Cards (2x2 grid) ───────────────────────────────────────────────
const cards = [
  {
    icon: "🚫",
    title: "No Credit Access",
    desc: "Banks reject farmers without formal documentation. No collateral, no credit score, no loan.",
    accent: "EF4444", // red
  },
  {
    icon: "🌧️",
    title: "Zero Crop Protection",
    desc: "Traditional insurance takes months to pay out. One bad season wipes out an entire family's income.",
    accent: "3B82F6", // blue
  },
  {
    icon: "💸",
    title: "Predatory Middlemen",
    desc: "Farmers sell at 30-50% below market price. No transparency, no bargaining power, no alternatives.",
    accent: "F59E0B", // amber
  },
  {
    icon: "🔒",
    title: "No Verifiable Identity",
    desc: "Without digital identity, farmers are invisible to DeFi protocols, aid programs, and formal markets.",
    accent: "8B5CF6", // purple
  },
];

const cardW = 5.6;
const cardH = 1.7;
const startX = 0.8;
const startY = 2.6;
const gapX = 6.0;
const gapY = 1.9;

cards.forEach((card, i) => {
  const col = i % 2;
  const row = Math.floor(i / 2);
  const x = startX + col * gapX;
  const y = startY + row * gapY;

  // Card background
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w: cardW,
    h: cardH,
    fill: { color: "111827" },
    line: { color: card.accent, transparency: 60, width: 1 },
    rectRadius: 0.06,
  });

  // Left accent bar on card
  slide.addShape(pptx.ShapeType.rect, {
    x: x + 0.15,
    y: y + 0.3,
    w: 0.06,
    h: 1.1,
    fill: { color: card.accent },
    line: { type: "none" },
  });

  // Icon + Title
  slide.addText(`${card.icon}  ${card.title}`, {
    x: x + 0.4,
    y: y + 0.2,
    w: cardW - 0.6,
    h: 0.5,
    fontSize: 16,
    fontFace: "Arial",
    bold: true,
    color: "FFFFFF",
  });

  // Description
  slide.addText(card.desc, {
    x: x + 0.4,
    y: y + 0.7,
    w: cardW - 0.7,
    h: 0.85,
    fontSize: 11.5,
    fontFace: "Arial",
    color: "9CA3AF",
    lineSpacingMultiple: 1.4,
  });
});

// ─── Bottom bar ─────────────────────────────────────────────────────────────
slide.addShape(pptx.ShapeType.rect, {
  x: 0,
  y: 7.1,
  w: 13.33,
  h: 0.4,
  fill: { color: "111827" },
  line: { type: "none" },
});

slide.addText("KisanSet  •  Blockchain-Powered Agricultural Finance  •  Solana  •  Parametric Insurance  •  Harvest Tokenization", {
  x: 0.8,
  y: 7.12,
  w: 11.5,
  h: 0.38,
  fontSize: 9.5,
  fontFace: "Arial",
  color: "6B7280",
  valign: "middle",
});

// KisanSet logo text (bottom right)
slide.addText([
  { text: "Kisan", options: { color: "FFFFFF", bold: true } },
  { text: "Set", options: { color: "10B981", bold: true } },
], {
  x: 11.0,
  y: 7.12,
  w: 1.8,
  h: 0.38,
  fontSize: 12,
  fontFace: "Arial",
  align: "right",
  valign: "middle",
});

// ─── Save ───────────────────────────────────────────────────────────────────
await pptx.writeFile({ fileName: "KisanSet_Problem_v2.pptx" });
console.log("✅ Created: KisanSet_Problem_v2.pptx");
