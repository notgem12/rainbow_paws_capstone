'use client';

import Image from 'next/image';
import { ChevronLeftIcon, ChevronRightIcon, CheckCircleIcon, ClockIcon, MapPinIcon } from '@heroicons/react/24/outline';
import { handleImageError } from '@/utils/imageUtils';
import { formatPrice } from '@/utils/numberUtils';

interface PackageCardProps {
  pkg: any;
  packageImageIndexes: Record<number, number>;
  onImageNext: (packageId: number, imageCount: number) => void;
  onImagePrev: (packageId: number, imageCount: number) => void;
  onImageDot: (packageId: number, imageIndex: number) => void;
  onViewPackage: (packageId: number) => void;
  isMobile?: boolean;
}

export default function PackageCard({
  pkg,
  packageImageIndexes,
  onImageNext,
  onImagePrev,
  onImageDot,
  onViewPackage,
  isMobile = false
}: PackageCardProps) {
  const mobileButtonClass = isMobile 
    ? "w-full px-6 py-4 bg-[var(--primary-green)] text-white rounded-lg hover:bg-[var(--primary-green-hover)] active:bg-[var(--primary-green-hover)] transition-all duration-200 font-semibold text-base shadow-md hover:shadow-lg active:scale-98"
    : "w-full px-4 py-3 bg-[var(--primary-green)] text-white rounded-lg hover:bg-[var(--primary-green-hover)] transition-colors font-semibold text-sm";

  const cardClass = isMobile
    ? "bg-white border border-gray-200 rounded-xl overflow-hidden shadow-lg hover:shadow-xl transition-all duration-300 transform hover:-translate-y-2 active:scale-98"
    : "bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1";

  return (
    <div className={isMobile ? "px-2" : ""}>
      <div className={cardClass}>
        <div className="h-48 relative overflow-hidden bg-gray-100 group">
          {pkg.images && pkg.images.length > 0 ? (
            <Image
              src={pkg.images[packageImageIndexes[pkg.id] || 0]}
              alt={pkg.name}
              fill
              className="object-cover"
              onError={(e) => handleImageError(e)}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-100">
              <div className="text-center p-4">
                <Image
                  src="/images/pet-placeholder.svg"
                  alt="No package image"
                  width={48}
                  height={48}
                  className="mx-auto text-gray-400"
                />
                <p className="mt-2 text-sm text-gray-500">No image available</p>
              </div>
            </div>
          )}

          {/* Navigation arrows for image carousel */}
          {pkg.images && pkg.images.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onImagePrev(pkg.id, pkg.images.length);
                }}
                className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              >
                <ChevronLeftIcon className="h-4 w-4" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onImageNext(pkg.id, pkg.images.length);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              >
                <ChevronRightIcon className="h-4 w-4" />
              </button>
            </>
          )}

          {/* Dot indicators */}
          {pkg.images && pkg.images.length > 1 && (
            <div className="absolute bottom-2 left-1/2 transform -translate-x-1/2 flex space-x-1">
              {pkg.images.map((_: any, index: number) => (
                <button
                  key={index}
                  onClick={(e) => {
                    e.stopPropagation();
                    onImageDot(pkg.id, index);
                  }}
                  className={`h-2 w-2 rounded-full transition-all duration-200 ${
                    (packageImageIndexes[pkg.id] || 0) === index
                      ? 'bg-white scale-110'
                      : 'bg-white/50 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          )}

          {/* Price Badge */}
          <div className="absolute top-3 right-3 bg-white/95 backdrop-blur-sm px-3 py-1 rounded-full shadow-sm">
            <span className="text-[var(--primary-green)] font-bold text-lg">
              {(() => {
                // Helper function to get starting price for weight-based pricing
                const getStartingPrice = (pkg: any) => {
                  if (pkg.pricingMode !== 'by_size' || !pkg.sizePricing || !Array.isArray(pkg.sizePricing)) {
                    return pkg.price;
                  }
                  
                  const validTiers = pkg.sizePricing.filter((tier: any) => Number(tier.price) > 0);
                  if (validTiers.length === 0) {
                    // For weight-based pricing, if no valid tiers, return 0 instead of base price
                    return 0;
                  }
                  
                  // Sort by weight range minimum and get the first (lowest) tier
                  const sortedTiers = validTiers.sort((a: any, b: any) => Number(a.weightRangeMin) - Number(b.weightRangeMin));
                  return Number(sortedTiers[0].price);
                };

                // For weight-based pricing, show the starting price from lowest tier
                if (pkg.pricingMode === 'by_size') {
                  const startingPrice = getStartingPrice(pkg);
                  return startingPrice > 0 ? `₱${formatPrice(startingPrice)}` : 'Weight-based pricing not configured';
                }
                // For fixed pricing, show the base price
                return `₱${formatPrice(pkg.price)}`;
              })()}
            </span>
          </div>
        </div>

        <div className="p-5">
          {/* Package Name */}
          <h3 className="font-bold text-xl text-gray-900 mb-2 line-clamp-2">{pkg.name}</h3>
          
          {/* Package Tags */}
          <div className="flex flex-wrap gap-2 mb-3">
            {pkg.category && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                {pkg.category}
              </span>
            )}
            {pkg.cremationType && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                {pkg.cremationType}
              </span>
            )}
            {pkg.processingTime && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                <ClockIcon className="w-3 h-3 mr-1" />
                {pkg.processingTime}
              </span>
            )}
          </div>

          {/* Description Preview */}
          {pkg.description && (
            <p className="text-gray-600 text-sm mb-3 line-clamp-2">
              {pkg.description}
            </p>
          )}

          {/* Key Inclusions */}
          {pkg.inclusions && pkg.inclusions.length > 0 && (
            <div className="mb-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Includes:</h4>
              <ul className="text-xs text-gray-600 space-y-1">
                {pkg.inclusions.slice(0, 3).map((inclusion: string, index: number) => (
                  <li key={index} className="flex items-center">
                    <CheckCircleIcon className="w-3 h-3 text-green-500 mr-2 flex-shrink-0" />
                    <span className="line-clamp-1">{inclusion}</span>
                  </li>
                ))}
                {pkg.inclusions.length > 3 && (
                  <li className="text-[var(--primary-green)] font-medium">
                    +{pkg.inclusions.length - 3} more inclusions
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Supported Pet Types */}
          {pkg.supportedPetTypes && pkg.supportedPetTypes.length > 0 && (
            <div className="mb-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Suitable for:</h4>
              <div className="flex flex-wrap gap-1">
                {pkg.supportedPetTypes.slice(0, 4).map((petType: string, index: number) => (
                  <span
                    key={index}
                    className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700"
                  >
                    {petType}
                  </span>
                ))}
                {pkg.supportedPetTypes.length > 4 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600">
                    +{pkg.supportedPetTypes.length - 4} more
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Weight-Based Pricing */}
          {pkg.pricingMode === 'by_size' && pkg.sizePricing && Array.isArray(pkg.sizePricing) && pkg.sizePricing.filter((t: any) => Number(t.price) > 0).length > 0 && (
            <div className="mb-4 p-3 bg-gray-50 rounded-lg border border-gray-200">
              <div className="flex items-center mb-2">
                <svg className="h-4 w-4 text-gray-600 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
                </svg>
                <span className="text-sm font-semibold text-gray-800">Additional Weight-Based Pricing</span>
              </div>
              <div className="space-y-2">
                {pkg.sizePricing.filter((t: any) => Number(t.price) > 0).map((tier: any, index: number) => (
                  <div key={index} className="flex items-center justify-between text-xs">
                    <span className="text-gray-700">
                      {tier.sizeCategory === 'small' ? 'Small' : 
                       tier.sizeCategory === 'medium' ? 'Medium' :
                       tier.sizeCategory === 'large' ? 'Large' :
                       tier.sizeCategory === 'extra_large' ? 'Extra Large' : 
                       tier.sizeCategory} ({tier.weightRangeMin}-{tier.weightRangeMax || '∞'}kg)
                    </span>
                    <span className="font-semibold text-gray-900">₱{formatPrice(Number(tier.price))}</span>
                  </div>
                ))}
                {Number(pkg.overageFeePerKg || 0) > 0 && (
                  <div className="flex items-center justify-between text-xs border-t border-gray-200 pt-2">
                    <span className="text-gray-700">Overage fee per kg</span>
                    <span className="font-semibold text-gray-900">₱{formatPrice(Number(pkg.overageFeePerKg))}/kg</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Remove Kg Price for non-weight-based pricing to avoid confusion */}

          {/* Delivery Info */}
          {Number(pkg.deliveryFeePerKm || 0) > 0 && (
            <div className="mb-4 p-2 bg-gray-50 rounded-lg">
              <div className="flex items-center text-xs text-gray-600">
                <MapPinIcon className="w-3 h-3 mr-1" />
                <span>Delivery: ₱{formatPrice(pkg.deliveryFeePerKm)}/km</span>
              </div>
            </div>
          )}

          {/* Action Button */}
          <button
            onClick={() => onViewPackage(pkg.id)}
            className={mobileButtonClass}
          >
            View Full Details
          </button>
        </div>
      </div>
    </div>
  );
}
