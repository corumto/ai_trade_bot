import json
from pathlib import Path

# Swap these two functions for Azure Blob Storage when deploying:
#
#   from azure.storage.blob import BlobServiceClient
#   _client = BlobServiceClient.from_connection_string(os.environ["AZURE_STORAGE_CONNECTION_STRING"])
#   _blob = _client.get_blob_client(container="portfolio", blob="positions.json")
#   def load_positions(): return json.loads(_blob.download_blob().readall())
#   def save_positions(p): _blob.upload_blob(json.dumps(p, indent=2), overwrite=True)

_FILE = Path(__file__).parent.parent / "mcp_server" / "positions.json"

_DEFAULTS = [
    { "sym": "NVDA",  "name": "NVIDIA Corp.",       "shares": 40,  "price": 131.26, "chg":  2.84, "vol": 0.030 },
    { "sym": "AAPL",  "name": "Apple Inc.",          "shares": 120, "price": 227.48, "chg":  0.62, "vol": 0.016 },
    { "sym": "MSFT",  "name": "Microsoft Corp.",     "shares": 65,  "price": 451.13, "chg": -0.41, "vol": 0.014 },
    { "sym": "AMZN",  "name": "Amazon.com Inc.",     "shares": 48,  "price": 201.55, "chg":  1.27, "vol": 0.022 },
    { "sym": "TSLA",  "name": "Tesla Inc.",          "shares": 55,  "price": 248.92, "chg": -1.88, "vol": 0.041 },
    { "sym": "GOOGL", "name": "Alphabet Inc.",       "shares": 35,  "price": 177.34, "chg":  0.93, "vol": 0.018 },
    { "sym": "META",  "name": "Meta Platforms",      "shares": 22,  "price": 564.20, "chg":  1.54, "vol": 0.024 },
    { "sym": "JPM",   "name": "JPMorgan Chase",      "shares": 80,  "price": 213.07, "chg": -0.22, "vol": 0.012 },
    { "sym": "V",     "name": "Visa Inc.",           "shares": 60,  "price": 289.41, "chg":  0.35, "vol": 0.011 },
    { "sym": "AMD",   "name": "Adv. Micro Devices",  "shares": 90,  "price": 142.78, "chg":  3.12, "vol": 0.035 },
]


def load_positions() -> list[dict]:
    if not _FILE.exists():
        return _DEFAULTS[:]
    return json.loads(_FILE.read_text())


def save_positions(positions: list[dict]) -> None:
    _FILE.write_text(json.dumps(positions, indent=2))


def reset_positions() -> None:
    save_positions(_DEFAULTS[:])
