import React from 'react';
import { BadgeCheck, MapPin, Package } from 'lucide-react';
import { formatListingPrice } from '../../lib/marketplaceService';
import { getCategoryName, type MarketplaceCategory, type ProviderListing } from '../../types/festiva';

interface ListingCardProps {
  listing: ProviderListing;
  categories: MarketplaceCategory[];
  compact?: boolean;
  onSelect: (listing: ProviderListing) => void;
}

export const ListingCard: React.FC<ListingCardProps> = ({
  listing,
  categories,
  compact = false,
  onSelect,
}) => {
  return (
    <article
      onClick={() => onSelect(listing)}
      className="festiva-card-hover group cursor-pointer overflow-hidden rounded-2xl bg-white flex flex-col"
    >
      <div className="aspect-[4/3] w-full overflow-hidden bg-[#F2EAE7]">
        {listing.images?.[0] ? (
          <img
            src={listing.images[0]}
            alt={listing.title}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center gap-1.5 text-[#6E5A58]">
            <Package className={compact ? 'h-7 w-7' : 'h-8 w-8'} />
            {!compact && <span className="text-[11px]">Sin fotografía</span>}
          </div>
        )}
      </div>

      <div className={compact ? 'p-4 flex-1 flex flex-col justify-between gap-2' : 'p-4 flex-1 flex flex-col justify-between gap-3'}>
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E5A58] truncate">
            <span>
              {getCategoryName(listing.category, categories)}
              {!compact && listing.subcategory ? ` · ${listing.subcategory}` : ''}
            </span>
          </p>

          <h3 className={compact ? 'text-sm font-bold text-[#1F1112] line-clamp-1' : 'text-sm sm:text-base font-extrabold text-[#1F1112] line-clamp-2 leading-snug'}>
            {listing.title}
          </h3>

          <p className={compact ? 'font-mono text-xs font-extrabold text-[#C81E2B] tabular-nums' : 'font-mono text-sm font-extrabold text-[#C81E2B] tabular-nums'}>
            <span>{formatListingPrice(listing)}</span>
          </p>
        </div>

        {!compact && (
          <div className="border-t border-[#FAF7F5] pt-2.5 flex items-center justify-between gap-2 text-xs text-[#6E5A58]">
            <div className="min-w-0">
              <p className="flex items-center gap-1 font-semibold text-[#1F1112] truncate">
                <span className="truncate">{listing.providerName}</span>
                {listing.providerVerified && (
                  <BadgeCheck className="h-3.5 w-3.5 text-[#C81E2B] shrink-0" />
                )}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] truncate">
                <MapPin className="h-3 w-3 shrink-0" />
                <span>{listing.location}</span>
              </p>
            </div>
            <span className="text-xs font-bold text-[#1F1112] shrink-0">Ver →</span>
          </div>
        )}
      </div>
    </article>
  );
};
