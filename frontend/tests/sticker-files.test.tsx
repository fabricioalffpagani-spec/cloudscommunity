// @vitest-environment node
import { zipSync } from "fflate";
import { expect, it } from "vitest";
import { importedStickers } from "../app/sticks/sticker-files";

it("extrai apenas mídias compatíveis de um pacote e mantém o arquivo GIF", async () => {
  const gif = new TextEncoder().encode("GIF89a");
  const zip = zipSync({ "colecao/gato.gif": gif, "notas.txt": new Uint8Array([65]) });
  const [sticker, extra] = await importedStickers(new File([new Uint8Array(zip)], "figurinhas.zip"));
  expect(extra).toBeUndefined();
  expect(sticker.name).toBe("gato.gif");
  expect(sticker.type).toBe("image/gif");
  expect(new Uint8Array(await sticker.arrayBuffer())).toEqual(gif);
});
