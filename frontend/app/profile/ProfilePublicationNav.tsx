import { SticksIcon } from "../components/ui-icons";

const publications = [
  {
    id: "clouds",
    label: "Cloudchats",
    path: "M8 19H6a4.7 4.7 0 0 1-.3-9.4 6.4 6.4 0 0 1 12.6 0A4.7 4.7 0 0 1 18 19h-6l-4 3Z",
  },
  {
    id: "sparks",
    label: "Sparks",
    path: "M6 19h12a4.7 4.7 0 0 0 .3-9.4 6.4 6.4 0 0 0-12.6 0A4.7 4.7 0 0 0 6 19Z M10.5 10.5l4.5 2.8-4.5 2.7Z",
  },
  {
    id: "sequences",
    label: "Sequências",
    path: "M6 4h12 M4 7h16 M5 10h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z M10 12.5l4 2.5-4 2.5Z",
  },
  {
    id: "reposts",
    label: "Republicados",
    path: "m16 3 4 4-4 4m4-4H8a4 4 0 0 0-4 4m4 10-4-4 4-4m-4 4h12a4 4 0 0 0 4-4",
  },
  { id: "sticks", label: "Sticks", path: null },
] as const;

export type ProfilePublication = (typeof publications)[number]["id"];

export function ProfilePublicationNav({
  active,
  onSelect,
}: {
  active: ProfilePublication;
  onSelect: (publication: ProfilePublication) => void;
}) {
  return (
    <nav aria-label="Publicações do perfil" className="border-b border-white/25 md:mb-4">
      <div className="grid grid-cols-5 md:mx-auto md:max-w-xs">
        {publications.map(({ id, label, path }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={active === id}
            title={label}
            onClick={() => onSelect(id)}
            className="relative grid h-12 place-items-center rounded-t-md text-white/60 transition-colors hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-violet-300 aria-pressed:text-[#d889ff] aria-pressed:after:absolute aria-pressed:after:bottom-[-1px] aria-pressed:after:left-1/2 aria-pressed:after:h-[3px] aria-pressed:after:w-8 aria-pressed:after:-translate-x-1/2 aria-pressed:after:rounded-t aria-pressed:after:bg-[#d889ff] max-md:[&>*]:scale-125 md:h-11"
          >
            {path ? <svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={path} />
            </svg> : <SticksIcon />}
          </button>
        ))}
      </div>
    </nav>
  );
}
