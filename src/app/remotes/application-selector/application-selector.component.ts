import { Location } from '@angular/common'
import { Component, DestroyRef, EventEmitter, Input, inject } from '@angular/core'
import { takeUntilDestroyed } from '@angular/core/rxjs-interop'
import { FormsModule } from '@angular/forms'
import { TranslateModule, TranslateService } from '@ngx-translate/core'
import { UserService } from '@onecx/angular-integration-interface'
import { ocxRemoteComponent, ocxRemoteWebcomponent } from '@onecx/angular-remote-components'
import { REMOTE_COMPONENT_CONFIG, RemoteComponentConfig } from '@onecx/angular-utils'
import { AutoCompleteCompleteEvent, AutoCompleteModule } from 'primeng/autocomplete'
import { FloatLabelModule } from 'primeng/floatlabel'
import { MessageModule } from 'primeng/message'
import { EMPTY, expand, reduce, ReplaySubject } from 'rxjs'

import { Application, ApplicationAPIService, Configuration } from 'src/app/shared/generated'
import { environment } from 'src/environments/environment'

export interface ApplicationSelection {
  productName: string | null
  appId: string | null
}

@Component({
  selector: 'app-application-selector',
  standalone: true,
  imports: [AutoCompleteModule, FloatLabelModule, FormsModule, MessageModule, TranslateModule],
  templateUrl: './application-selector.component.html',
  styleUrl: './application-selector.component.scss'
})
export class ApplicationSelectorComponent implements ocxRemoteComponent, ocxRemoteWebcomponent {
  private readonly applicationApi = inject(ApplicationAPIService)
  private readonly destroyRef = inject(DestroyRef)
  private readonly remoteComponentConfig = inject<ReplaySubject<RemoteComponentConfig>>(REMOTE_COMPONENT_CONFIG)
  private readonly translateService = inject(TranslateService)
  private readonly userService = inject(UserService)
  private readonly pageSize = 100

  @Input() productName: string | null = null
  @Input() appId: string | null = null
  @Input() disabled = false
  @Input() showValidation = false
  @Input() selectionChange = new EventEmitter<ApplicationSelection>()
  @Input() set ocxRemoteComponentConfig(config: RemoteComponentConfig) {
    this.ocxInitRemoteComponent(config)
  }

  applications: Application[] = []
  products: string[] = []
  productSuggestions: string[] = []
  appSuggestions: string[] = []
  loadFailed = false

  constructor() {
    this.userService.lang$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lang) => this.translateService.use(lang))
  }

  ocxInitRemoteComponent(config: RemoteComponentConfig): void {
    this.remoteComponentConfig.next(config)
    this.applicationApi.configuration = new Configuration({
      basePath: Location.joinWithSlash(config.baseUrl, environment.apiPrefix)
    })
    const search = (pageNumber: number) =>
      this.applicationApi.searchApplications({ applicationSearchCriteria: { pageNumber, pageSize: this.pageSize } })
    let fetched = 0

    search(0)
      .pipe(
        expand((page, index) => {
          fetched += page.stream?.length ?? 0
          return page.stream?.length && fetched < (page.totalElements ?? 0) ? search(index + 1) : EMPTY
        }),
        reduce((applications, page) => [...applications, ...(page.stream ?? [])], [] as Application[]),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (applications) => {
          this.applications = applications
          this.products = [
            ...new Set(applications.map((app) => app.productName).filter((name): name is string => !!name))
          ]
          this.loadFailed = false
        },
        error: (error) => {
          this.loadFailed = true
          console.error('Failed to load applications for the application selector', error)
        }
      })
  }

  searchProducts(event: AutoCompleteCompleteEvent): void {
    this.productSuggestions = this.matching(this.products, event.query)
  }

  searchApps(event: AutoCompleteCompleteEvent): void {
    const appIds = this.applications
      .filter((app) => !this.productName || app.productName === this.productName)
      .map((app) => app.appId)
      .filter((appId): appId is string => !!appId)
    this.appSuggestions = this.matching([...new Set(appIds)], event.query)
  }

  changeProduct(productName: string | null): void {
    if (productName !== this.productName) {
      this.productName = productName
      this.appId = null
      this.emitSelection()
    }
  }

  changeApp(appId: string | null): void {
    if (appId !== this.appId) {
      this.appId = appId
      this.emitSelection()
    }
  }

  private emitSelection(): void {
    this.selectionChange.emit({ productName: this.productName, appId: this.appId })
  }

  private matching(values: string[], query: string): string[] {
    const normalized = (query ?? '').toLowerCase()
    return values.filter((value) => value.toLowerCase().includes(normalized))
  }
}
