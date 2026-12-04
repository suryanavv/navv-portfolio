// Structured data (JSON-LD) for search engines and AI assistants, built from the site's content
// at build time so it always matches the page. No browser APIs: this runs in Node via vite.config.
import { PROFILE, WORK, PROJECTS, SKILL_GROUPS, EXPERTISE, LINKS } from "./data"

// Other spellings people search for. Kept here because they never appear on the page.
const FULL_NAME = "Surya Naveen Veeravalli"
const ALTERNATE_NAMES = ["Surya Naveen", "Naveen Veeravalli", "Surya Veeravalli", "suryanavv"]

export function buildJsonLd(siteUrl: string, buildDate: string) {
  const person = `${siteUrl}/#person`
  const current = WORK.find((job) => !job.end)
  const [region, country] = PROFILE.place.split(",").map((part) => part.trim())

  const graph = [
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: `${siteUrl}/`,
      name: PROFILE.name,
      inLanguage: "en",
      publisher: { "@id": person },
    },
    {
      "@type": "ProfilePage",
      "@id": `${siteUrl}/#profilepage`,
      url: `${siteUrl}/`,
      name: `${PROFILE.name}, ${PROFILE.role.toLowerCase()}`,
      isPartOf: { "@id": `${siteUrl}/#website` },
      mainEntity: { "@id": person },
      dateModified: buildDate,
      inLanguage: "en",
    },
    {
      "@type": "Person",
      "@id": person,
      name: FULL_NAME,
      alternateName: ALTERNATE_NAMES,
      url: `${siteUrl}/`,
      image: `${siteUrl}/og-image.png`,
      email: `mailto:${PROFILE.email}`,
      jobTitle: PROFILE.role,
      description: PROFILE.intro.join(" "),
      ...(current && {
        worksFor: { "@type": "Organization", name: current.company, ...(current.url && { url: current.url }) },
      }),
      address: { "@type": "PostalAddress", addressRegion: region, addressCountry: country },
      hasOccupation: {
        "@type": "Occupation",
        name: PROFILE.role,
        occupationLocation: { "@type": "State", name: region },
        skills: EXPERTISE.map((item) => item.title).join(", "),
      },
      knowsAbout: SKILL_GROUPS.flatMap((group) => group.skills.map((skill) => skill.name)),
      sameAs: LINKS.map((link) => link.href),
    },
    ...PROJECTS.map((project) => ({
      "@type": "SoftwareSourceCode",
      "@id": `${siteUrl}/#${project.slug}`,
      name: project.title,
      description: `${project.summary}. ${project.detail}`,
      url: project.live,
      codeRepository: project.repo,
      programmingLanguage: "TypeScript",
      image: `${siteUrl}${project.image}-1600.webp`,
      dateCreated: String(project.year),
      author: { "@id": person },
    })),
  ]

  // Escape "<" so the JSON can never close the surrounding <script> tag.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2).replace(/</g, "\\u003c")
}
