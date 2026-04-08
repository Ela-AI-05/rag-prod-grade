import asyncio
import os
import re

from bs4 import BeautifulSoup
from langchain_community.document_loaders import (
    PyPDFDirectoryLoader,
    RecursiveUrlLoader,
    GithubFileLoader,
)


def get_urls(file_path: str) -> list[str]:
    urls = []
    with open(file_path, "r") as f:
        for line in f:
            line = line.strip()
            if line.startswith("http"):
                urls.append(line)
    return urls


def bs4_extractor(html: str) -> str:
    """Extract main content from HTML, removing navigation, headers, footers, etc."""
    soup = BeautifulSoup(html, "lxml")
    for tag in soup.find_all(["nav", "header", "footer", "aside", "script", "style"]):
        tag.decompose()
    main = soup.find("main") or soup.find("article") or soup.find(attrs={"role": "main"})
    text = main.get_text(separator="\n", strip=True) if main else soup.get_text(separator="\n", strip=True)
    return re.sub(r"\n\n+", "\n\n", text).strip()


async def _load_one_url(url: str, max_depth: int = 2):
    loader = RecursiveUrlLoader(url=url, extractor=bs4_extractor, max_depth=max_depth)
    docs = []
    async for doc in loader.alazy_load():
        docs.append(doc)
    return docs


async def load_web_docs(urls: list[str], max_depth: int = 2):
    """Load documents from a list of URLs with recursive crawling."""
    results = await asyncio.gather(*[_load_one_url(url, max_depth) for url in urls])
    docs = []
    for batch in results:
        docs.extend(batch)
    return docs


def load_pdf_docs(folder_path: str):
    loader = PyPDFDirectoryLoader(folder_path)
    return loader.load()


def _file_filter(file: str) -> bool:
    return file.endswith(".md")


async def _load_one_github_repo(url: str):
    split_array = url.split("/")
    owner = split_array[3]
    repo = split_array[4]

    for branch in ["main", "master"]:
        try:
            github_loader = GithubFileLoader(
                repo=f"{owner}/{repo}",
                access_token=os.getenv("GITHUB_PERSONAL_ACCESS_TOKEN"),
                file_filter=_file_filter,
                branch=branch,
            )
            docs = []
            async for doc in github_loader.alazy_load():
                docs.append(doc)
            return docs
        except Exception:
            continue
    print(f"Failed to load: {url}")
    return []


async def load_github_docs(file_path: str):
    urls = get_urls(file_path)
    results = await asyncio.gather(*[_load_one_github_repo(url) for url in urls])
    docs = []
    for batch in results:
        docs.extend(batch)
    return docs
