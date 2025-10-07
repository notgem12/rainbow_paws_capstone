'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowLeftIcon,
  ClockIcon,
  MapPinIcon,
  XCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  StarIcon
} from '@heroicons/react/24/outline';

import ReviewsList from '@/components/reviews/ReviewsList';
import StaticMapComponent from '@/components/map/StaticMapComponent';
import PackageCard from '@/components/packages/PackageCard';
// OTP verification is handled by the layout
// LocationData type removed with geolocation utils
type LocationData = {
  address: string;
  coordinates?: [number, number];
  source: 'profile' | 'default' | 'geolocation';
};

interface ServiceDetailPageProps {
  userData?: any;
}

function ServiceDetailPage({ userData }: ServiceDetailPageProps) {
  const params = useParams();
  const router = useRouter();
  const providerId = params.id;

  const [provider, setProvider] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  // Removed unused booking form state variables
  const [activeTab, setActiveTab] = useState('packages');

  // Will fetch real data from API

  // State for package carousel
  const [currentPackageIndex, setCurrentPackageIndex] = useState(0);
  const [itemsPerPage, setItemsPerPage] = useState(3);
  const [packageImageIndexes, setPackageImageIndexes] = useState<Record<number, number>>({});
  const [sortBy, setSortBy] = useState('all');
  
  // Touch/swipe gesture state
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);

  // Get user location from profile with coordinates support
  // Remove hardcoded default address
  const [userLocation, setUserLocation] = useState<LocationData | null>(null);

  useEffect(() => {
    const getLocation = () => {
      // Use userData prop first (from server), then fallback to session storage
      let currentUserData = userData;

      // Only check session storage if userData prop is not available
      if (!currentUserData && typeof window !== 'undefined') {
        const sessionUserData = sessionStorage.getItem('user_data');
        if (sessionUserData) {
          try {
            currentUserData = JSON.parse(sessionUserData);
          } catch (error) {
            console.error('Failed to parse user data from session storage:', error);
          }
        }
      }

      // Set location based on current user data
      let location = null;
      if (currentUserData?.address && currentUserData.address.trim() !== '') {
        location = {
          address: currentUserData.address,
          source: 'profile' as const
        };
      }

      setUserLocation(location);
    };

    // Run immediately
    getLocation();

    // Listen for custom events (when profile is updated) - optimized
    const handleUserDataUpdate = (event: CustomEvent) => {
      if (event.detail) {
        // Update session storage with new data
        try {
          sessionStorage.setItem('user_data', JSON.stringify(event.detail));
        } catch (error) {
          console.error('Failed to update session storage:', error);
        }

        // Update location only if address actually changed
        const newAddress = event.detail.address?.trim() || '';
        const currentAddress = userLocation?.address?.trim() || '';
        
        if (newAddress !== currentAddress) {
          setUserLocation(newAddress ? {
            address: newAddress,
            source: 'profile' as const
          } : null);
        }
      }
    };

    window.addEventListener('userDataUpdated', handleUserDataUpdate as EventListener);

    return () => {
      window.removeEventListener('userDataUpdated', handleUserDataUpdate as EventListener);
    };
  }, [userData, userLocation?.address]);

  // Function to sort packages based on selected criteria
  const getSortedPackages = () => {
    if (!provider || !provider.packages) return [];

    let sortedPackages = [...provider.packages];

    switch (sortBy) {
      case 'price_low':
        return sortedPackages.sort((a, b) => a.price - b.price);
      case 'price_high':
        return sortedPackages.sort((a, b) => b.price - a.price);
      default:
        return sortedPackages;
    }
  };

  useEffect(() => {
    // Fetch real provider data
    const fetchData = async () => {
      try {
        // Fetch provider details with user location for accurate distance calculation (if available)
        let apiUrl = `/api/service-providers/${providerId}`;
        
                 if (userLocation) {
           apiUrl += `?location=${encodeURIComponent(userLocation.address)}`;
         }

        const providerResponse = await fetch(apiUrl);

        if (!providerResponse.ok) {
          throw new Error('Failed to fetch provider details');
        }

        const providerData = await providerResponse.json();

        // Fetch packages for this provider
        const packagesResponse = await fetch(`/api/packages?providerId=${providerId}`);

        if (!packagesResponse.ok) {
          console.error('Packages API error:', packagesResponse.status, packagesResponse.statusText);
          throw new Error(`Failed to fetch packages: ${packagesResponse.status} ${packagesResponse.statusText}`);
        }

        const packagesData = await packagesResponse.json();
        console.log('Packages data received:', packagesData);

        // The packages already contain images from the database via the /api/packages endpoint
        const packages = packagesData.packages || [];
        console.log('Packages array:', packages);

        // Combine provider data with packages (images are already included)
        const providerWithPackages = {
          ...providerData.provider,
          packages: packages
        };

        // Check if provider has no packages
        if (packages.length === 0) {
          console.warn(`Provider ${providerId} has no packages available`);
        }

        setProvider(providerWithPackages);

        // Removed unused pets fetching
      } catch (error) {
        console.error('Error fetching service details:', error);
        setError('Failed to load provider details');
      }
    };

    if (providerId) {
      fetchData();
    }
  }, [providerId, userLocation]);

  const handleNextPackage = () => {
    const sortedPackages = getSortedPackages();
    if (sortedPackages.length > itemsPerPage && currentPackageIndex < sortedPackages.length - itemsPerPage) {
      setCurrentPackageIndex(currentPackageIndex + itemsPerPage);
    }
  };

  const handlePrevPackage = () => {
    if (currentPackageIndex >= itemsPerPage) {
      setCurrentPackageIndex(currentPackageIndex - itemsPerPage);
    }
  };

  // Reset package index when sort criteria changes
  useEffect(() => {
    setCurrentPackageIndex(0);
  }, [sortBy]);

  // Responsive items per page: 1 on mobile, 2 on tablet, 3 on desktop
  useEffect(() => {
    const updateItemsPerPage = () => {
      if (typeof window === 'undefined') return;
      const w = window.innerWidth;
      if (w < 768) {
        setItemsPerPage(1);
      } else if (w < 1024) {
        setItemsPerPage(2);
      } else {
        setItemsPerPage(3);
      }
    };
    updateItemsPerPage();
    window.addEventListener('resize', updateItemsPerPage);
    return () => window.removeEventListener('resize', updateItemsPerPage);
  }, []);

  const handleViewPackage = (packageId: number) => {
    router.push(`/user/furparent_dashboard/services/${providerId}/packages/${packageId}`);
  };

  // Functions for individual package image carousels
  const handlePackageImageNext = (packageId: number, imageCount: number) => {
    setPackageImageIndexes(prev => ({
      ...prev,
      [packageId]: ((prev[packageId] || 0) + 1) % imageCount
    }));
  };

  const handlePackageImagePrev = (packageId: number, imageCount: number) => {
    setPackageImageIndexes(prev => ({
      ...prev,
      [packageId]: ((prev[packageId] || 0) - 1 + imageCount) % imageCount
    }));
  };

  const handlePackageImageDot = (packageId: number, imageIndex: number) => {
    setPackageImageIndexes(prev => ({
      ...prev,
      [packageId]: imageIndex
    }));
  };

  // Touch/swipe gesture handlers for mobile carousel
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    
    const distance = touchStart - touchEnd;
    const isLeftSwipe = distance > 50;
    const isRightSwipe = distance < -50;

    if (isLeftSwipe) {
      handleNextPackage();
    }
    if (isRightSwipe) {
      handlePrevPackage();
    }
  };

  // Removed unused booking form functions

  return (
    <div className="min-h-screen">
      {/* Navigation is now handled by layout */}

      {error ? (
        <div className="max-w-7xl mx-auto py-12 px-4 sm:px-6 lg:px-8">
          <div className="bg-red-50 border border-red-200 p-8 rounded-lg text-center">
            <XCircleIcon className="h-16 w-16 text-red-500 mx-auto mb-4" />
            <h2 className="text-2xl font-semibold text-red-800 mb-3">Provider Not Found</h2>
            <p className="text-red-700 mb-6 max-w-lg mx-auto">{error || "We couldn't find the service provider you're looking for. It may have been removed or is temporarily unavailable."}</p>
            <div className="flex flex-col sm:flex-row justify-center gap-4">
              <button
                onClick={() => router.back()}
                className="px-6 py-3 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300 transition-colors flex items-center justify-center"
              >
                <ArrowLeftIcon className="h-5 w-5 mr-2" />
                Go Back
              </button>
              <Link
                href="/user/furparent_dashboard/services"
                className="px-6 py-3 bg-[var(--primary-green)] text-white rounded-md hover:bg-[var(--primary-green-hover)] transition-colors flex items-center justify-center"
              >
                Browse All Providers
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Provider Banner - Mobile Optimized */}
          <div className="relative bg-gray-800 -mt-8 -mx-4 sm:-mx-6 lg:-mx-8 text-white">
            <div className="absolute inset-0 overflow-hidden">
              {provider?.profile_picture ? (
                <Image
                  src={`/api/image/profile-pictures/${provider.id}/${provider.profile_picture.split('/').pop()}`}
                  alt={`${provider?.name || 'Provider'} Profile`}
                  fill
                  className="object-cover"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.style.display = 'none';
                    const parent = target.parentElement;
                    if (parent) {
                      parent.innerHTML = `<div class="absolute inset-0 bg-[url('/bg_2.png')] bg-cover bg-center"></div>`;
                    }
                  }}
                />
              ) : (
                <div className="absolute inset-0 bg-[url('/bg_2.png')] bg-cover bg-center" />
              )}
            </div>
            <div className="absolute inset-0 bg-[var(--primary-green-light)] mix-blend-multiply" aria-hidden="true" />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--primary-green)] via-transparent to-transparent md:bg-gradient-to-r" aria-hidden="true" />

            <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 md:py-16 lg:py-20 xl:py-24 text-center lg:text-left">
              <div className="flex flex-col lg:flex-row gap-4 lg:gap-8 items-start">
                <div className="w-full lg:w-1/2 order-2 lg:order-1">
                  <div className="flex flex-col items-center lg:items-start gap-2 lg:gap-4 mb-4">
                    <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl xl:text-5xl font-bold text-white tracking-tight text-center lg:text-left">{provider?.name || 'Loading...'}</h1>
                    <div className="flex-shrink-0 flex items-center bg-white/10 backdrop-blur-sm px-3 py-1 rounded-full text-sm">
                      <StarIcon className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-300 mr-2" />
                      <span className="font-semibold text-white">{provider?.rating ? provider.rating.toFixed(1) : 'New'}</span>
                    </div>
                  </div>
                  <p className="mt-3 lg:mt-4 text-sm sm:text-base lg:text-lg text-white/80 flex items-center justify-center lg:justify-start">
                    <MapPinIcon className="h-4 w-4 lg:h-5 lg:w-5 mr-2 flex-shrink-0" />
                    <span className="text-center lg:text-left">{provider?.address?.replace(', Philippines', '') || 'Loading...'}</span>
                  </p>
                  {provider?.operational_hours && provider.operational_hours !== 'Not specified' && (
                    <p className="mt-2 lg:mt-2 text-sm sm:text-base lg:text-lg text-white/80 flex items-center justify-center lg:justify-start">
                      <ClockIcon className="h-4 w-4 lg:h-5 lg:w-5 mr-2 flex-shrink-0" />
                      <span className="text-center lg:text-left">{provider?.operational_hours}</span>
                    </p>
                  )}
                  <div className="mt-4 lg:mt-6 border-l-4 border-white/30 pl-4 lg:pl-6 max-w-md mx-auto lg:mx-0">
                    <p className="text-white/90 text-sm sm:text-base lg:text-lg italic leading-relaxed text-center lg:text-left">
                      &quot;{provider?.description || 'Professional pet cremation services with care and compassion.'}&quot;
                    </p>
                  </div>
                </div>
                
                                 {/* Map Section - Right Side - Mobile Optimized */}
                 <div className="w-full lg:w-1/2 order-1 lg:order-2 mb-4 lg:mb-0">
                   <StaticMapComponent
                     providerAddress={provider?.address}
                     providerName={provider?.name}
                     className="w-full h-48 sm:h-64 md:h-72 lg:h-80 xl:h-96"
                   />
                 </div>
              </div>
            </div>
          </div>

                     {/* Main Content - Mobile Optimized */}
           <div className="bg-gray-50 py-6 sm:py-8 md:py-12">
             <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
               {/* Back button and Tabs - Mobile Optimized */}
               <div className="flex flex-col gap-4 mb-6 sm:mb-8">
                 <button
                   onClick={() => router.back()}
                   className="flex items-center justify-center sm:justify-start text-[var(--primary-green)] hover:text-[var(--primary-green-hover)] transition-colors py-2"
                 >
                   <ArrowLeftIcon className="h-5 w-5 mr-2" />
                   <span className="font-medium">Back to Services</span>
                 </button>
                 
                 <div className="flex space-x-1 bg-gray-200 p-1 rounded-lg self-center w-full sm:w-auto">
                   <button
                     onClick={() => setActiveTab('packages')}
                     className={`flex-1 sm:flex-none px-4 py-3 sm:px-4 sm:py-2 text-sm font-medium rounded-md ${
                       activeTab === 'packages' ? 'bg-white text-[var(--primary-green)] shadow' : 'text-gray-600 hover:bg-gray-300'
                     }`}
                   >
                     Packages
                   </button>
                   <button
                     onClick={() => setActiveTab('reviews')}
                     className={`flex-1 sm:flex-none px-4 py-3 sm:px-4 sm:py-2 text-sm font-medium rounded-md ${
                       activeTab === 'reviews' ? 'bg-white text-[var(--primary-green)] shadow' : 'text-gray-600 hover:bg-gray-300'
                     }`}
                   >
                     Reviews
                   </button>
                 </div>
               </div>

                             {activeTab === 'packages' && (
                 <div>
                   <div className="flex flex-col gap-4 mb-6">
                     <h2 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-bold text-[var(--primary-green)] text-center md:text-left">Our Packages</h2>
                     <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center md:justify-start gap-3 sm:gap-0">
                       <span className="text-gray-700 text-sm sm:text-base text-center sm:text-left">Sort By:</span>
                       <div className="relative">
                         <select
                           value={sortBy}
                           onChange={(e) => setSortBy(e.target.value)}
                           className="w-full sm:w-auto appearance-none bg-white border border-gray-300 rounded-lg py-3 sm:py-2 pl-3 pr-10 text-sm focus:outline-none focus:ring-[var(--primary-green)] focus:border-[var(--primary-green)]"
                         >
                           <option value="all">All</option>
                           <option value="price_low">Price: Low to High</option>
                           <option value="price_high">Price: High to Low</option>
                         </select>
                         <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-700">
                           <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20">
                             <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                           </svg>
                         </div>
                       </div>
                     </div>
                   </div>

                  <div className="h-px w-full bg-gray-300 mb-8"></div>

                                     {/* Packages Carousel */}
                   <div className="relative">
                     <div className="flex items-center justify-between mb-6">
                       <button
                         onClick={handlePrevPackage}
                         disabled={currentPackageIndex === 0}
                        className="hidden md:inline-flex p-2 rounded-full bg-[var(--primary-green)] text-white disabled:opacity-50 disabled:cursor-not-allowed"
                       >
                         <ChevronLeftIcon className="h-6 w-6" />
                       </button>
 
                      {/* Mobile carousel with navigation controls */}
                      <div className="md:hidden w-full mx-2 sm:mx-4">
                        {/* Mobile navigation arrows */}
                        <div className="flex items-center justify-between mb-6 px-2">
                                    <button
                            onClick={handlePrevPackage}
                            disabled={currentPackageIndex === 0}
                            className="flex items-center justify-center p-3 rounded-full bg-[var(--primary-green)] text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl transition-all duration-200 active:scale-95"
                          >
                            <ChevronLeftIcon className="h-6 w-6" />
                                    </button>
                          
                          <div className="flex space-x-3">
                            {getSortedPackages().length > 0 && Array.from({ length: Math.ceil(getSortedPackages().length / itemsPerPage) }).map((_, index) => (
                                      <button
                                        key={index}
                                onClick={() => setCurrentPackageIndex(index * itemsPerPage)}
                                className={`h-3 w-3 rounded-full transition-all duration-200 ${
                                  Math.floor(currentPackageIndex / itemsPerPage) === index 
                                    ? 'bg-[var(--primary-green)] scale-125 shadow-md' 
                                    : 'bg-gray-300 hover:bg-gray-400'
                                }`}
                                aria-label={`Go to page ${index + 1}`}
                                      />
                                    ))}
                                  </div>
                          
                          <button
                            onClick={handleNextPackage}
                            disabled={getSortedPackages().length <= itemsPerPage || currentPackageIndex >= getSortedPackages().length - itemsPerPage}
                            className="flex items-center justify-center p-3 rounded-full bg-[var(--primary-green)] text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl transition-all duration-200 active:scale-95"
                          >
                            <ChevronRightIcon className="h-6 w-6" />
                          </button>
                              </div>

                        {/* Package counter and swipe instruction */}
                        <div className="text-center mb-6">
                          <div className="inline-flex items-center px-4 py-2 bg-gray-100 rounded-full mb-2">
                            <span className="text-sm font-medium text-gray-700">
                              Package {Math.floor(currentPackageIndex / itemsPerPage) + 1} of {Math.ceil(getSortedPackages().length / itemsPerPage)}
                                      </span>
                          </div>
                          <p className="text-xs text-gray-500">
                            Swipe left/right or use arrows to browse packages
                          </p>
                        </div>

                        <div 
                          className="touch-pan-y"
                          onTouchStart={handleTouchStart}
                          onTouchMove={handleTouchMove}
                          onTouchEnd={handleTouchEnd}
                        >
                          {getSortedPackages().slice(currentPackageIndex, currentPackageIndex + itemsPerPage).map((pkg: any) => (
                            <PackageCard
                              key={pkg.id}
                              pkg={pkg}
                              packageImageIndexes={packageImageIndexes}
                              onImageNext={handlePackageImageNext}
                              onImagePrev={handlePackageImagePrev}
                              onImageDot={handlePackageImageDot}
                              onViewPackage={handleViewPackage}
                              isMobile={true}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Desktop grid */}
                      <div className="hidden md:grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 w-full mx-2 sm:mx-4">
                        {getSortedPackages().slice(currentPackageIndex, currentPackageIndex + itemsPerPage).map((pkg: any) => (
                          <PackageCard
                            key={pkg.id}
                            pkg={pkg}
                            packageImageIndexes={packageImageIndexes}
                            onImageNext={handlePackageImageNext}
                            onImagePrev={handlePackageImagePrev}
                            onImageDot={handlePackageImageDot}
                            onViewPackage={handleViewPackage}
                            isMobile={false}
                          />
                        ))}
                      </div>

                      <button
                        onClick={handleNextPackage}
                        disabled={getSortedPackages().length <= itemsPerPage || currentPackageIndex >= getSortedPackages().length - itemsPerPage}
                        className="hidden md:inline-flex p-2 rounded-full bg-[var(--primary-green)] text-white disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <ChevronRightIcon className="h-6 w-6" />
                      </button>
                    </div>

                    {/* Pagination dots */}
                    <div className="hidden md:flex justify-center space-x-2">
                      {getSortedPackages().length > 0 && Array.from({ length: Math.ceil(getSortedPackages().length / itemsPerPage) }).map((_, index) => (
                        <button
                          key={index}
                          onClick={() => setCurrentPackageIndex(index * itemsPerPage)}
                          className={`h-2 w-2 rounded-full ${Math.floor(currentPackageIndex / itemsPerPage) === index ? 'bg-[var(--primary-green)]' : 'bg-gray-300'}`}
                          aria-label={`Go to page ${index + 1}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
              
                             {activeTab === 'reviews' && (
                 <div>
                   <div className="text-center mb-6 sm:mb-8">
                     <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-[var(--primary-green)] mb-2">What Our Customers Say</h2>
                     <p className="text-gray-600 max-w-2xl mx-auto text-sm sm:text-base px-4 sm:px-0">
                       Read authentic reviews from pet parents who have trusted us with their beloved companions.
                     </p>
                   </div>
                   <ReviewsList providerId={Number(providerId)} className="" />
                 </div>
               )}
            </div>
          </div>
        </>
      )}


    </div>
  );
}

// OTP verification is handled by the layout
export default ServiceDetailPage;
