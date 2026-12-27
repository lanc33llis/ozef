import { notFound } from "next/navigation";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  EditOnGitHub,
} from "fumadocs-ui/layouts/docs/page";
import components, { createRelativeLink } from "fumadocs-ui/mdx";

import { source } from "../../lib/source";

type Props = { params: Promise<{ slug?: string[] }> };

export function generateStaticParams() {
  return source.generateParams();
}

async function getPage({ params }: Props) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  return page;
}

export async function generateMetadata(props: Props) {
  const { data } = await getPage(props);
  return { title: data.title, description: data.description };
}

export default async function Page(props: Props) {
  const page = await getPage(props);
  const { body: MDX, toc } = await page.data.load();
  return (
    <DocsPage toc={toc}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <MDX
          components={{ ...components, a: createRelativeLink(source, page) }}
        />
      </DocsBody>
      <EditOnGitHub
        href={
          "https://github.com/lanc33llis/ozef/edit/main/docs/content/" +
          page.path
        }
      />
    </DocsPage>
  );
}
