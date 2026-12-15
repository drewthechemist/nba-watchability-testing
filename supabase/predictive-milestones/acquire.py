"""Download public season parquet, report actual schema and immutable input fingerprint.
No provider credentials, no production writes. Research only.
"""
import argparse, hashlib, json, pathlib, urllib.request
import pyarrow.parquet as pq

def acquire(season, directory):
    if season not in (2024, 2025, 2026):
        raise ValueError("outside frozen study seasons")
    directory.mkdir(parents=True, exist_ok=True)
    name = f"pbp_regular_{season}.parquet"
    url = f"https://github.com/ramirobentes/nba_data/releases/download/pbp/{name}"
    path = directory / name
    temp = path.with_suffix(".partial")
    digest = hashlib.sha256()
    size = 0
    try:
        with urllib.request.urlopen(url, timeout=60) as response, temp.open("wb") as out:
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > 512 * 1024 * 1024:
                    raise ValueError("archive exceeds size limit")
                digest.update(chunk)
                out.write(chunk)
        parquet = pq.ParquetFile(temp)
        schema = [{"name": f.name, "type": str(f.type)} for f in parquet.schema_arrow]
        if parquet.metadata.num_rows < 100000:
            raise ValueError("unexpectedly incomplete season")
        manifest = {"season": season, "url": url, "sha256": digest.hexdigest(),
                    "bytes": size, "rows": parquet.metadata.num_rows, "columns": schema}
        temp.replace(path)
        (directory / f"manifest-{season}.json").write_text(json.dumps(manifest, indent=2))
        return manifest
    finally:
        temp.unlink(missing_ok=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--season", type=int, required=True)
    parser.add_argument("--output", type=pathlib.Path, required=True)
    args = parser.parse_args()
    print(json.dumps(acquire(args.season, args.output), indent=2))
