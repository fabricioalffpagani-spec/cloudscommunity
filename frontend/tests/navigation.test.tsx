import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MobileFeedHeader } from "../app/components/MobileAppChrome";
import { messagesConversationHref, requestedConversationId } from "../app/lib/navigation-memory";
import { CloudScopeTabs } from "../app/components/CloudScopeTabs";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/read" }));
vi.mock("../app/components/session-user", () => ({ useSessionUser: () => ({ user: null }), SessionUserAvatar: () => null }));

describe("Mobile feed navigation", () => {
  it("shows Converse ao vivo, Em alta and Leia Conversas in that order", () => {
    render(<MobileFeedHeader active="following" />);
    const feedNavigation = screen.getByRole("navigation", { name: "Categorias do feed" });
    expect(within(feedNavigation).getAllByRole("link").map((link) => link.textContent)).toEqual(["Converse ao vivo", "Em alta", "Leia Conversas"]);
    expect(screen.getByRole("link", { name: "Ir para a página inicial" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Converse ao vivo" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Em alta" })).toHaveAttribute("href", "/trending");
    expect(screen.getByRole("link", { name: "Leia Conversas" })).toHaveAttribute("href", "/read");
  });
});

describe("Cloud feed filters", () => {
  it("switches between recommended clouds and clouds from followed people", () => {
    const onChange = vi.fn();
    render(<CloudScopeTabs value="for-you" onChange={onChange} />);
    expect(screen.getByRole("tab", { name: "For You" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Seguindo" }));
    expect(onChange).toHaveBeenCalledWith("following");
  });
});

describe("Navigation memory", () => {
  it("stores a selected direct conversation in the URL and restores it on return", () => {
    const href = messagesConversationHref("conversation 1");
    expect(href).toBe("/messages?conversation=conversation%201");
    expect(requestedConversationId(new URLSearchParams(href.split("?")[1]))).toBe("conversation 1");
  });

  it("keeps the base Messages route without an open conversation", () => {
    expect(requestedConversationId(new URLSearchParams())).toBeNull();
  });
});
