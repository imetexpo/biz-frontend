"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { adminApi } from "@/lib/admin-api"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { adminCardShell, adminPrimaryBtn } from "./admin-dashboard-theme"
import {
  Target,
  Clock,
  CheckCircle,
  TrendingUp,
  XCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Store,
  FileUp,
} from "lucide-react"
import { PromotionMarketingReportsDialog } from "@/components/admin/promotion-marketing-reports-dialog"
import { resolvePromotionPackageLabel } from "@/lib/promotion-package-constants"

type PromotionStatus = "PENDING" | "APPROVED" | "REJECTED" | "ACTIVE" | "EXPIRED" | string

interface OrganizerPromotion {
  id: string
  organizer?: {
    organizationName?: string
    firstName?: string
    lastName?: string
    email?: string
  }
  event?: { id: string; title: string }
  packageType: string
  status: PromotionStatus
  amount: number
  createdAt: string
  duration?: number
  startDate?: string
  endDate?: string
  targetCategories?: string[]
  impressions?: number
  clicks?: number
  conversions?: number
  conversionVisitors?: number
  conversionExhibitors?: number
  conversionSpeakers?: number
  updatedAt?: string
}

interface ExhibitorPromotion {
  id: string
  exhibitor?: {
    company?: string
    firstName?: string
    lastName?: string
    email?: string
  }
  event?: { id: string; title: string }
  packageType: string
  status: PromotionStatus
  amount: number
  createdAt: string
  duration?: number
  startDate?: string
  endDate?: string
  targetCategories?: string[]
  impressions?: number
  clicks?: number
  conversions?: number
  conversionVisitors?: number
  conversionExhibitors?: number
  conversionSpeakers?: number
  updatedAt?: string
}

interface PromotionsDashboardProps {
  onNavigate?: (subId: string) => void
}

function formatPromotionDate(value?: string) {
  if (!value) return "-"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "-" : format(date, "MMM dd, yyyy")
}

function countByStatus(items: { status: PromotionStatus }[], status: string) {
  return items.filter((item) => item.status === status).length
}

export default function PromotionsDashboard({ onNavigate }: PromotionsDashboardProps) {
  const [organizerPromotions, setOrganizerPromotions] = useState<OrganizerPromotion[]>([])
  const [exhibitorPromotions, setExhibitorPromotions] = useState<ExhibitorPromotion[]>([])
  const [loading, setLoading] = useState(true)
  const [reportsPromotion, setReportsPromotion] = useState<{
    id: string
    packageType: string
    eventTitle?: string
    accountName?: string
  } | null>(null)
  const [detailSelection, setDetailSelection] = useState<{ id: string; source: "Organizer" | "Exhibitor" } | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        const [organizerData, exhibitorData] = await Promise.all([
          adminApi<{ promotions?: OrganizerPromotion[] }>("/organizers/promotions"),
          adminApi<ExhibitorPromotion[]>("/exhibitors/promotions"),
        ])
        setOrganizerPromotions(organizerData.promotions ?? [])
        setExhibitorPromotions(Array.isArray(exhibitorData) ? exhibitorData : [])
      } catch (error) {
        console.error("Failed to load promotions dashboard:", error)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  useEffect(() => {
    const syncDetailSelection = () => {
      const params = new URLSearchParams(window.location.search)
      const id = params.get("promotionId")
      const source = params.get("promotionSource")
      setDetailSelection(
        id && (source === "Organizer" || source === "Exhibitor") ? { id, source } : null,
      )
    }
    syncDetailSelection()
    window.addEventListener("popstate", syncDetailSelection)
    return () => window.removeEventListener("popstate", syncDetailSelection)
  }, [])

  const allPromotions = useMemo(() => {
    const organizerRows = organizerPromotions.map((p) => ({
      ...p,
      source: "Organizer" as const,
      name:
        p.organizer?.organizationName ||
        [p.organizer?.firstName, p.organizer?.lastName].filter(Boolean).join(" ") ||
        "Unknown organizer",
      email: p.organizer?.email ?? "",
    }))
    const exhibitorRows = exhibitorPromotions.map((p) => ({
      ...p,
      source: "Exhibitor" as const,
      name:
        p.exhibitor?.company ||
        [p.exhibitor?.firstName, p.exhibitor?.lastName].filter(Boolean).join(" ") ||
        "Unknown exhibitor",
      email: p.exhibitor?.email ?? "",
    }))
    return [...organizerRows, ...exhibitorRows].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [organizerPromotions, exhibitorPromotions])

  const stats = useMemo(
    () => ({
      total: allPromotions.length,
      pending: countByStatus(allPromotions, "PENDING"),
      approved: countByStatus(allPromotions, "APPROVED"),
      active: countByStatus(allPromotions, "ACTIVE"),
      rejected: countByStatus(allPromotions, "REJECTED"),
      organizerTotal: organizerPromotions.length,
      exhibitorTotal: exhibitorPromotions.length,
    }),
    [allPromotions, organizerPromotions.length, exhibitorPromotions.length],
  )

  const recentPromotions = allPromotions.slice(0, 10)

  const openPromotionDetails = (promotion: { id: string; source: "Organizer" | "Exhibitor" }) => {
    const url = new URL(window.location.href)
    url.searchParams.set("promotionId", promotion.id)
    url.searchParams.set("promotionSource", promotion.source)
    window.history.pushState(window.history.state, "", url)
    setDetailSelection({ id: promotion.id, source: promotion.source })
  }

  const backToPromotions = () => {
    const url = new URL(window.location.href)
    url.searchParams.delete("promotionId")
    url.searchParams.delete("promotionSource")
    window.history.replaceState(window.history.state, "", url)
    setDetailSelection(null)
  }

  const selectedPromotion = detailSelection
    ? allPromotions.find((promotion) => promotion.id === detailSelection.id && promotion.source === detailSelection.source)
    : null

  if (detailSelection) {
    if (loading) {
      return (
        <div className="space-y-4">
          <Button type="button" variant="ghost" onClick={backToPromotions}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to promotions
          </Button>
          <Card className={adminCardShell}><CardContent className="py-12 text-center text-muted-foreground">Loading promotion details...</CardContent></Card>
        </div>
      )
    }

    if (!selectedPromotion) {
      return (
        <div className="space-y-4">
          <Button type="button" variant="ghost" onClick={backToPromotions}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to promotions
          </Button>
          <Card className={adminCardShell}><CardContent className="py-12 text-center text-muted-foreground">Promotion not found.</CardContent></Card>
        </div>
      )
    }

    return (
      <div className="space-y-6">
        <Button type="button" variant="ghost" onClick={backToPromotions} className="-ml-3">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to promotions
        </Button>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Promotion Details</h1>
            <p className="mt-2 text-slate-600">{selectedPromotion.event?.title || "No event linked"}</p>
          </div>
          <div className="flex gap-2">
            <Badge variant="outline">{selectedPromotion.source}</Badge>
            <Badge>{selectedPromotion.status}</Badge>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className={adminCardShell}>
            <CardHeader><CardTitle>Promotion</CardTitle><CardDescription>Package, payment, and request status</CardDescription></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div><p className="text-sm text-muted-foreground">Package</p><p className="font-medium">{resolvePromotionPackageLabel(selectedPromotion.packageType)}</p></div>
              <div><p className="text-sm text-muted-foreground">Amount</p><p className="font-medium">${selectedPromotion.amount.toLocaleString()}</p></div>
              <div><p className="text-sm text-muted-foreground">Status</p><p className="font-medium">{selectedPromotion.status}</p></div>
              <div><p className="text-sm text-muted-foreground">Promotion ID</p><p className="break-all font-mono text-xs">{selectedPromotion.id}</p></div>
            </CardContent>
          </Card>

          <Card className={adminCardShell}>
            <CardHeader><CardTitle>Account and event</CardTitle><CardDescription>Who submitted this promotion and what it promotes</CardDescription></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div><p className="text-sm text-muted-foreground">Account</p><p className="font-medium">{selectedPromotion.name}</p></div>
              <div><p className="text-sm text-muted-foreground">Email</p><p className="break-all font-medium">{selectedPromotion.email || "-"}</p></div>
              <div><p className="text-sm text-muted-foreground">Source</p><p className="font-medium">{selectedPromotion.source}</p></div>
              <div><p className="text-sm text-muted-foreground">Event</p><p className="font-medium">{selectedPromotion.event?.title || "No event linked"}</p></div>
            </CardContent>
          </Card>
        </div>

        <Card className={adminCardShell}>
          <CardHeader><CardTitle>Promotion schedule and audience</CardTitle><CardDescription>Dates, duration, and targeting</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-sm text-muted-foreground">Submitted</p><p className="font-medium">{formatPromotionDate(selectedPromotion.createdAt)}</p></div>
            <div><p className="text-sm text-muted-foreground">Starts</p><p className="font-medium">{formatPromotionDate(selectedPromotion.startDate)}</p></div>
            <div><p className="text-sm text-muted-foreground">Ends</p><p className="font-medium">{formatPromotionDate(selectedPromotion.endDate)}</p></div>
            <div><p className="text-sm text-muted-foreground">Duration</p><p className="font-medium">{selectedPromotion.duration ? `${selectedPromotion.duration} days` : "-"}</p></div>
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="mb-2 text-sm text-muted-foreground">Target categories</p>
              {selectedPromotion.targetCategories?.length ? (
                <div className="flex flex-wrap gap-2">{selectedPromotion.targetCategories.map((category) => <Badge key={category} variant="secondary">{category}</Badge>)}</div>
              ) : <p className="text-sm">No category targeting set</p>}
            </div>
          </CardContent>
        </Card>

        <Card className={adminCardShell}>
          <CardHeader><CardTitle>Performance</CardTitle><CardDescription>Promotion activity to date</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-muted-foreground">Impressions</p><p className="mt-1 text-2xl font-bold">{(selectedPromotion.impressions ?? 0).toLocaleString()}</p></div>
            <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-muted-foreground">Clicks</p><p className="mt-1 text-2xl font-bold">{(selectedPromotion.clicks ?? 0).toLocaleString()}</p></div>
            <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-muted-foreground">Conversions</p><p className="mt-1 text-2xl font-bold">{(selectedPromotion.conversions ?? 0).toLocaleString()}</p></div>
          </CardContent>
        </Card>

        {(selectedPromotion.status === "ACTIVE" || selectedPromotion.status === "APPROVED") && (
          <Button
            type="button"
            variant="outline"
            className="border-[#004A96]/30 text-[#004A96] hover:bg-[#004A96]/5"
            onClick={() => setReportsPromotion({
              id: selectedPromotion.id,
              packageType: selectedPromotion.packageType,
              eventTitle: selectedPromotion.event?.title,
              accountName: selectedPromotion.name,
            })}
          >
            <FileUp className="mr-2 h-4 w-4" /> View marketing reports
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Promotions Dashboard</h1>
        <p className="mt-2 text-slate-600">
          Overview of organizer and exhibitor promotion requests across the platform
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className={adminCardShell}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-slate-600">Total Requests</CardTitle>
            <Target className="h-4 w-4 text-[#004A96]" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats.organizerTotal} organizer · {stats.exhibitorTotal} exhibitor
            </p>
          </CardContent>
        </Card>

        <Card className={adminCardShell}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-slate-600">Pending Review</CardTitle>
            <Clock className="h-4 w-4 text-yellow-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pending}</div>
          </CardContent>
        </Card>

        <Card className={adminCardShell}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-slate-600">Active</CardTitle>
            <TrendingUp className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.active}</div>
          </CardContent>
        </Card>

        <Card className={adminCardShell}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-slate-600">Approved</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.approved}</div>
            {stats.rejected > 0 && (
              <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                <XCircle className="h-3 w-3 text-red-500" />
                {stats.rejected} rejected
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className={adminCardShell}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <Building2 className="h-5 w-5 text-[#004A96]" />
              Organizer Promotions
            </CardTitle>
            <CardDescription>Event promotion requests submitted by organizers</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-3xl font-bold">{stats.organizerTotal}</p>
              <p className="text-sm text-muted-foreground">
                {countByStatus(organizerPromotions, "PENDING")} pending review
              </p>
            </div>
            <Button variant="outline" className="border-[#004A96]/30 text-[#004A96] hover:bg-[#004A96]/5" onClick={() => onNavigate?.("promotions")}>
              Manage
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>

        <Card className={adminCardShell}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <Store className="h-5 w-5 text-[#004A96]" />
              Exhibitor Promotions
            </CardTitle>
            <CardDescription>Promotion requests from exhibitors</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-3xl font-bold">{stats.exhibitorTotal}</p>
              <p className="text-sm text-muted-foreground">
                {countByStatus(exhibitorPromotions, "PENDING")} pending review
              </p>
            </div>
            <Button variant="outline" className="border-[#004A96]/30 text-[#004A96] hover:bg-[#004A96]/5" onClick={() => onNavigate?.("exhibitors-promotions")}>
              Manage
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className={adminCardShell}>
        <CardHeader>
          <CardTitle className="text-slate-900">Recent Promotion Requests</CardTitle>
          <CardDescription>Latest organizer and exhibitor promotion submissions</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Source</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Package</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="text-right">Reports</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      Loading promotions...
                    </TableCell>
                  </TableRow>
                ) : recentPromotions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      No promotion requests yet
                    </TableCell>
                  </TableRow>
                ) : (
                  recentPromotions.map((promotion) => (
                    <TableRow
                      key={`${promotion.source}-${promotion.id}`}
                      tabIndex={0}
                      aria-label={`View ${promotion.name} promotion details`}
                      className="cursor-pointer"
                      onClick={(event) => {
                        if (event.target instanceof Element && event.target.closest("button")) return
                        openPromotionDetails(promotion)
                      }}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          openPromotionDetails(promotion)
                        }
                      }}
                    >
                      <TableCell>
                        <Badge variant="outline">{promotion.source}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{promotion.name}</div>
                        {promotion.email && (
                          <div className="text-xs text-muted-foreground">{promotion.email}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        {promotion.event?.title ? (
                          <span className="text-sm">{promotion.event.title}</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">No event linked</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{promotion.packageType}</Badge>
                      </TableCell>
                      <TableCell className="font-medium">${promotion.amount}</TableCell>
                      <TableCell>
                        <Badge
                          className={cn(
                            promotion.status === "PENDING"
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : promotion.status === "ACTIVE"
                                ? "bg-[#004A96] text-white"
                                : "",
                          )}
                          variant={promotion.status === "PENDING" ? "outline" : "default"}
                        >
                          {promotion.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {format(new Date(promotion.createdAt), "MMM dd, yyyy")}
                      </TableCell>
                      <TableCell className="text-right">
                        {promotion.status === "ACTIVE" || promotion.status === "APPROVED" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-[#004A96]/30 text-[#004A96] hover:bg-[#004A96]/5"
                            onClick={() =>
                              setReportsPromotion({
                                id: promotion.id,
                                packageType: promotion.packageType,
                                eventTitle: promotion.event?.title,
                                accountName: promotion.name,
                              })
                            }
                          >
                            <FileUp className="mr-1 h-3.5 w-3.5" />
                            Leads
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {reportsPromotion && (
        <PromotionMarketingReportsDialog
          open={!!reportsPromotion}
          onOpenChange={(open) => !open && setReportsPromotion(null)}
          promotionId={reportsPromotion.id}
          packageType={reportsPromotion.packageType}
          eventTitle={reportsPromotion.eventTitle}
          accountName={reportsPromotion.accountName}
        />
      )}
    </div>
  )
}
