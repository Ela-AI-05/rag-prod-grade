import asyncio
import os
from bs4 import BeautifulSoup
from langchain_community.document_loaders import PyPDFDirectoryLoader, RecursiveUrlLoader, GithubFileLoader


def get_urls(file_path):
    urls = []
    with open(file_path, "r") as f:
        for line in f:
            line = line.strip()
            if line.startswith("http"):
                urls.append(line)
    return urls


def bs4_extractor(html):
    soup = BeautifulSoup(html, "lxml")
    return soup.get_text(separator="\n", strip=True)


async def _load_one_url(url):
    loader = RecursiveUrlLoader(url=url, extractor=bs4_extractor, max_depth=1)
    docs = []
    async for doc in loader.alazy_load():
        docs.append(doc)
    return docs

async def load_web_docs(file_path):
    urls = get_urls(file_path)
    results = await asyncio.gather(*[_load_one_url(url) for url in urls])
    docs = []
    for batch in results:
        for doc in batch:
            docs.append(doc)
    return docs


def load_pdf_docs(folder_path):
    loader = PyPDFDirectoryLoader(folder_path)
    docs = loader.load()
    return docs

def file_filter(file: str):
    return file.endswith(".md")

async def _load_one_github_repo(url):
    split_array = url.split("/")
    owner = split_array[3]
    repo = split_array[4]

    for branch in ["main", "master"]:
        try:
            githubFilesLoader = GithubFileLoader(
                repo=f"{owner}/{repo}", 
                access_token=os.getenv("GITHUB_PERSONAL_ACCESS_TOKEN"), 
                file_filter= file_filter,
                branch=branch)
            docs =[]
            async for doc in githubFilesLoader.alazy_load():
                docs.append(doc)
            return docs
        except Exception as e:
            continue  
    print(f"Failed to load: {url}")                                                                                                  
    return []   
    

async def load_github_docs(file_path):
    urls = get_urls(file_path)
    results = await asyncio.gather(*[_load_one_github_repo(url) for url in urls])
    docs = []
    for batch in results:
      for doc in batch:
        docs.append(doc)
    return docs
