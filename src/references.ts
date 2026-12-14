// Keep the reference local until submit. Flatten to a bounded still so Clipboard
// metadata, animated content and the original file path never reach the agent.
export const referenceLimit = 3;
export const maxEncodedLength = 440000;
export const referenceTypes = "image/png,image/jpeg,image/webp,image/gif,image/avif";
export async function prepareReference(file: File) {
  if (!referenceTypes.split(",").includes(file.type))
    throw Error("请选择 PNG、JPEG、WebP、GIF 或 AVIF 图片");
  if (file.size > 32 * 1024 * 1024) throw Error("参考图过大，请选择 32 MB 以内的图片");
  const image = await createImageBitmap(file).catch(() => {
    throw Error("无法读取参考图，请换一张图片");
  });
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw Error("无法处理参考图");
    for (const edge of [1440, 1080, 800, 540]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.88);
      if (url.startsWith("data:image/jpeg;base64,") && url.length <= maxEncodedLength) return url;
    }
    throw Error("参考图压缩失败，请缩小后重试");
  } finally {
    image.close();
  }
}
