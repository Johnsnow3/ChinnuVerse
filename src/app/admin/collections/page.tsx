"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FolderKanban, Loader2, Plus, Search, Star, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import type { AdminCollectionItemRecord, AdminCollectionRecord } from "@/types/admin";
import type { MovieCard } from "@/types/media";

function slugify(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export default function AdminCollectionsPage() {
  const { toast } = useToast();
  const [collections, setCollections] = useState<AdminCollectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaPending, setSchemaPending] = useState(false);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [isFeatured, setIsFeatured] = useState(true);
  const [published, setPublished] = useState(true);
  const [displayOrder, setDisplayOrder] = useState(0);
  const [selectedItems, setSelectedItems] = useState<AdminCollectionItemRecord[]>([]);
  const [saving, setSaving] = useState(false);

  const [catalogQ, setCatalogQ] = useState("");
  const [catalogHits, setCatalogHits] = useState<MovieCard[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);

  const loadCollections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/collections", { cache: "no-store" });
      const json = (await res.json()) as {
        collections?: AdminCollectionRecord[];
        schemaPending?: boolean;
      };
      setCollections(json.collections ?? []);
      setSchemaPending(Boolean(json.schemaPending));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  const searchCatalogTitles = async () => {
    if (catalogQ.trim().length < 2) return;
    setSearchingCatalog(true);
    try {
      const res = await fetch(
        `/api/catalog/search?q=${encodeURIComponent(catalogQ.trim())}&perPage=6`
      );
      const json = (await res.json()) as { items?: MovieCard[] };
      setCatalogHits(json.items ?? []);
    } finally {
      setSearchingCatalog(false);
    }
  };

  const addCatalogItem = (card: MovieCard) => {
    const exists = selectedItems.some(
      (i) => i.providerKey === card.provider && i.subjectId === card.subjectId
    );
    if (exists) return;
    setSelectedItems((prev) => [
      ...prev,
      {
        providerKey: card.provider,
        subjectId: card.subjectId,
        detailPath: card.detailPath ?? null,
        mediaType: card.mediaType,
        titleSnapshot: card.title,
        posterSnapshot: card.posterUrl ?? null,
        displayOrder: prev.length,
      },
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          slug: slug || slugify(title),
          description: description.trim() || null,
          isFeatured,
          published,
          displayOrder,
          items: selectedItems,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to create collection");

      setTitle("");
      setSlug("");
      setDescription("");
      setSelectedItems([]);
      setCatalogHits([]);
      toast({ title: "Collection created & published", tone: "success" });
      await loadCollections();
    } catch (err) {
      toast({
        title: "Collection creation failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-warm-white">
          Curated Collections
        </h1>
        <p className="text-xs text-muted">
          Build featured editorial rows on the homepage using verified provider catalog titles.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4 text-cinema-red" />
            Create Curated Collection
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="col-title"
                  className="block text-xs font-medium text-warm-white"
                >
                  Collection Title
                </label>
                <input
                  id="col-title"
                  required
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (!slug) setSlug(slugify(e.target.value));
                  }}
                  placeholder="Midnight Classics"
                  className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="col-slug"
                  className="block text-xs font-medium text-warm-white"
                >
                  Slug (lowercase)
                </label>
                <input
                  id="col-slug"
                  required
                  value={slug}
                  onChange={(e) => setSlug(slugify(e.target.value))}
                  placeholder="midnight-classics"
                  className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 font-mono text-xs text-warm-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="col-order"
                  className="block text-xs font-medium text-warm-white"
                >
                  Display Order
                </label>
                <input
                  id="col-order"
                  type="number"
                  min={0}
                  value={displayOrder}
                  onChange={(e) => setDisplayOrder(Number(e.target.value))}
                  className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="col-desc"
                className="block text-xs font-medium text-warm-white"
              >
                Description (optional)
              </label>
              <input
                id="col-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Handpicked cinema highlights..."
                className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-xs text-warm-white"
              />
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-xs text-warm-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="h-4 w-4 accent-cinema-red"
                />
                Publish Publicly
              </label>
              <label className="flex items-center gap-2 text-xs text-warm-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="h-4 w-4 accent-cinema-red"
                />
                Feature on Homepage
              </label>
            </div>

            {/* Catalog Picker */}
            <div className="space-y-2 rounded-xl border border-border bg-midnight p-3.5">
              <p className="text-xs font-medium text-warm-white">
                Add Verified Titles ({selectedItems.length} selected)
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={catalogQ}
                  onChange={(e) => setCatalogQ(e.target.value)}
                  placeholder="Search MovieBox catalog to add..."
                  className="h-9 flex-1 rounded-lg border border-border-strong bg-charcoal px-3 text-xs text-warm-white"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={searchingCatalog}
                  onClick={() => void searchCatalogTitles()}
                >
                  <Search className="h-3.5 w-3.5" />
                  Find
                </Button>
              </div>

              {catalogHits.length > 0 && (
                <div className="grid gap-2 pt-2 sm:grid-cols-2">
                  {catalogHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => addCatalogItem(hit)}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-charcoal px-3 py-2 text-left text-xs hover:border-cinema-red cursor-pointer"
                    >
                      <span className="truncate text-warm-white">
                        {hit.title} ({hit.year ?? "N/A"})
                      </span>
                      <span className="shrink-0 text-[10px] text-gold">+ Add</span>
                    </button>
                  ))}
                </div>
              )}

              {selectedItems.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {selectedItems.map((item) => (
                    <button
                      key={`${item.providerKey}:${item.subjectId}`}
                      type="button"
                      onClick={() =>
                        setSelectedItems((prev) =>
                          prev.filter(
                            (p) =>
                              !(
                                p.providerKey === item.providerKey &&
                                p.subjectId === item.subjectId
                              )
                          )
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-cinema-red/40 bg-cinema-red/15 px-3 py-1 text-[11px] text-warm-white cursor-pointer"
                    >
                      {item.titleSnapshot}
                      <span className="text-muted">×</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={saving || schemaPending}
            >
              {saving ? "Saving..." : "Save Collection"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
          Loading collections...
        </div>
      ) : collections.length === 0 ? (
        <div className="rounded-2xl border border-border bg-charcoal p-8 text-center text-xs text-muted">
          No curated collections created yet.
        </div>
      ) : (
        <div className="space-y-3">
          {collections.map((c) => (
            <div
              key={c.id}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-charcoal p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <FolderKanban className="h-4 w-4 text-cinema-red" />
                  <span className="text-sm font-semibold text-warm-white">
                    {c.title}
                  </span>
                  <Badge variant={c.publishedAt ? "success" : "neutral"}>
                    {c.publishedAt ? "Published" : "Draft"}
                  </Badge>
                  {c.isFeatured && (
                    <Badge variant="gold">
                      <Star className="mr-1 h-3 w-3" />
                      Featured
                    </Badge>
                  )}
                  <Badge variant="outline">{c.items.length} titles</Badge>
                </div>
                <p className="font-mono text-[11px] text-muted-2">/{c.slug}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await fetch("/api/admin/collections", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        id: c.id,
                        published: !Boolean(c.publishedAt),
                      }),
                    });
                    await loadCollections();
                  }}
                >
                  {c.publishedAt ? "Unpublish" : "Publish"}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  aria-label={`Delete collection ${c.title}`}
                  onClick={async () => {
                    await fetch(`/api/admin/collections?id=${encodeURIComponent(c.id)}`, {
                      method: "DELETE",
                    });
                    toast({ title: "Collection deleted", tone: "info" });
                    await loadCollections();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
