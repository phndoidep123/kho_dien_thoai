"""Huan luyen phan loai cam xuc (TF-IDF 1-2 gram + Multinomial Naive Bayes).
Chay (tu thu muc backend): python train_sentiment.py   -> trained_models/sentiment_model.pkl
In Accuracy / Precision / Recall / F1 tren tap kiem thu (20%, phan tang)"""
import os
import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix

df = pd.read_csv("datasets/synthetic_train.csv").dropna(subset=["sentence", "sentiment"])
X, y = df["sentence"].astype(str).str.lower(), df["sentiment"]


def build():
    return make_pipeline(TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True), MultinomialNB())


Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
m = build().fit(Xtr, ytr)
pred = m.predict(Xte)
print(f"Accuracy (tap kiem thu {len(Xte)} cau): {accuracy_score(yte, pred):.3f}")
print(classification_report(yte, pred, digits=3))
print("Ma tran nham lan (hang=that, cot=du doan):", list(m.classes_))
print(confusion_matrix(yte, pred, labels=m.classes_))

final = build().fit(X, y)          # ban cuoi huan luyen tren toan bo du lieu
os.makedirs("trained_models", exist_ok=True)
joblib.dump(final, "trained_models/sentiment_model.pkl")
print(f"--> [HOAN THANH] {len(X)} cau mau -> trained_models/sentiment_model.pkl")
