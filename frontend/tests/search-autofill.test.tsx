import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchModal } from "../app/components/SearchModal";
import { HomeSearch } from "../app/components/HomeSearch";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: null }),
}));

describe("ordinary search field", () => {
  it("uses a single-line textarea and opts out of credential autofill", () => {
    render(<SearchModal onClose={vi.fn()} />);
    const search = screen.getByRole("textbox", {
      name: "Buscar Clouds e pessoas",
    });
    expect(search.tagName).toBe("TEXTAREA");
    expect(search).toHaveAttribute("autocomplete", "off");
    expect(search).toHaveAttribute("inputmode", "text");
    expect(search).toHaveAttribute("rows", "1");
    expect(search).toHaveAttribute("aria-multiline", "false");
    expect(search).toHaveAttribute("data-lpignore", "true");
    expect(search).toHaveAttribute("data-1p-ignore", "true");
  });
});

it("expande a pesquisa da home, foca o campo e restaura a lupa pelo X ou pelo toque fora", () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ searches: [] })));
  function Home() {
    const [open, setOpen] = useState(false);
    return <HomeSearch open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} profile={<button type="button">Meu perfil</button>} />;
  }
  const { container } = render(<Home />);
  const lupa = screen.getByRole("button", { name: "Pesquisar" });
  expect(lupa).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(lupa);
  const field = screen.getByRole("textbox", { name: "Buscar Clouds e pessoas" });
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "Cinema" } });
  fireEvent.click(screen.getByRole("button", { name: "Fechar pesquisa" }));
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(lupa).toHaveFocus();
  fireEvent.click(lupa);
  expect(field).toHaveValue("");
  fireEvent.click(container.querySelector(".home-search-dismiss")!);
  expect(lupa).toHaveAttribute("aria-expanded", "false");
});
