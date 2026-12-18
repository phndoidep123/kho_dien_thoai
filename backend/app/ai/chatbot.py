"""AI Chatbot tư vấn điện thoại: Intent Classification (TF-IDF + LogReg) + NLU rút trích thực thể (ngân sách, RAM, hãng)."""
import json, random, re
import joblib
from ..config import settings

CONF_THRESHOLD = 0.30
FALLBACK = ("Mình chưa hiểu rõ ý bạn. Bạn có thể hỏi theo nhu cầu như: 'máy chơi game mượt', "
            "'chụp ảnh đẹp', 'pin trâu', 'giá rẻ dưới 7 triệu', hoặc hỏi về bảo hành, giao hàng nhé.")


def extract_entities(text: str) -> dict:
    t = text.lower()
    ent: dict = {}
    # Ngân sách: "dưới 10 triệu", "15tr", "tầm 8 triệu", "10 củ"
    m = re.search(r"(dưới|tầm|khoảng|không quá|max|<)?\s*(\d+(?:[.,]\d+)?)\s*(triệu|tr|củ)\b", t)
    if m:
        val = float(m.group(2).replace(",", ".")) * 1_000_000
        ent["budget"] = val
        ent["budget_mode"] = "max" if (m.group(1) in ("dưới", "không quá", "max", "<")) or not m.group(1) else "around"
    m = re.search(r"(\d+)\s*gb\s*ram|ram\s*(\d+)", t)
    if m:
        ent["ram_gb"] = int(m.group(1) or m.group(2))
    for b in ("iphone", "apple", "samsung", "xiaomi", "oppo", "vivo", "realme", "google", "pixel"):
        if b in t:
            ent["brand"] = {"iphone": "Apple", "pixel": "Google"}.get(b, b.capitalize())
            break
    return ent


class ChatbotService:
    def __init__(self):
        self.model = None
        self.intents: dict[str, dict] = {}

    def load(self):
        p = settings.MODEL_DIR / "chatbot_model.pkl"
        f = settings.DATASET_DIR / "chatbot_intents.json"
        if p.exists() and f.exists():
            self.model = joblib.load(p)
            data = json.load(open(f, encoding="utf-8"))
            self.intents = {i["tag"]: i for i in data["intents"]}
        return self.model is not None

    def classify(self, text: str) -> tuple[str | None, float]:
        if self.model is None and not self.load():
            return None, 0.0
        proba = self.model.predict_proba([text.lower()])[0]
        i = int(proba.argmax())
        conf = float(proba[i])
        return (str(self.model.classes_[i]) if conf >= CONF_THRESHOLD else None), conf

    def reply_for(self, tag: str | None) -> tuple[str, str]:
        if not tag or tag not in self.intents:
            return FALLBACK, "info"
        it = self.intents[tag]
        return random.choice(it["responses"]), it.get("action", "info")


chatbot_service = ChatbotService()
