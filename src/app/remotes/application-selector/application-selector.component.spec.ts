import { ComponentFixture, fakeAsync, flushMicrotasks, TestBed } from '@angular/core/testing'
import { provideNoopAnimations } from '@angular/platform-browser/animations'
import { AppStateService, UserService } from '@onecx/angular-integration-interface'
import { provideTranslateTestingService } from '@onecx/angular-testing'
import { getScopeIdentifier, REMOTE_COMPONENT_CONFIG, RemoteComponentConfig } from '@onecx/angular-utils'
import { of, ReplaySubject, throwError } from 'rxjs'

import { ApplicationAPIService } from 'src/app/shared/generated'
import { ApplicationSelectorComponent } from './application-selector.component'

describe('ApplicationSelectorComponent', () => {
  let component: ApplicationSelectorComponent
  let fixture: ComponentFixture<ApplicationSelectorComponent>
  const searchApplications = jasmine.createSpy('searchApplications')
  const api = { configuration: {}, searchApplications }
  const config = { appId: 'permission-ui', productName: 'onecx-permission', permissions: [], baseUrl: '/permission' }
  let remoteConfig: ReplaySubject<RemoteComponentConfig>

  beforeEach(async () => {
    searchApplications.calls.reset()
    remoteConfig = new ReplaySubject<RemoteComponentConfig>(1)
    await TestBed.configureTestingModule({
      imports: [ApplicationSelectorComponent],
      providers: [
        provideNoopAnimations(),
        provideTranslateTestingService({ en: require('src/assets/i18n/en.json') }),
        { provide: UserService, useValue: { lang$: of('en') } },
        { provide: AppStateService, useValue: { currentMfe$: of({ productName: 'ai', appId: 'provider-ui' }) } },
        { provide: REMOTE_COMPONENT_CONFIG, useValue: remoteConfig }
      ]
    })
      .overrideComponent(ApplicationSelectorComponent, {
        set: { providers: [{ provide: ApplicationAPIService, useValue: api }] }
      })
      .compileComponents()
    fixture = TestBed.createComponent(ApplicationSelectorComponent)
    component = fixture.componentInstance
  })

  it('scopes PrimeNG styles to the permission remote rather than the hosting MFE', fakeAsync(() => {
    searchApplications.and.returnValue(of({ stream: [], totalElements: 0 }))
    let styleScope: string | undefined
    getScopeIdentifier(TestBed.inject(AppStateService), false, remoteConfig).then((scope) => (styleScope = scope))

    component.ocxInitRemoteComponent(config)
    flushMicrotasks()

    expect(styleScope).toBe('onecx-permission|permission-ui')
  }))

  it('loads all pages and filters app IDs by product', () => {
    searchApplications.and.returnValues(
      of({ stream: [{ productName: 'crm', appId: 'crm-app' }], totalElements: 2 }),
      of({ stream: [{ productName: 'portal', appId: 'portal-app' }], totalElements: 2 })
    )
    component.ocxInitRemoteComponent(config)
    expect(searchApplications.calls.count()).toBe(2)
    expect(searchApplications.calls.mostRecent().args[0].applicationSearchCriteria.pageNumber).toBe(1)
    expect(component.products).toEqual(['crm', 'portal'])
    component.productName = 'crm'
    component.searchApps({ originalEvent: new Event('input'), query: 'APP' })
    expect(component.appSuggestions).toEqual(['crm-app'])
  })

  it('clears the app and emits the changed product', () => {
    component.productName = 'crm'
    component.appId = 'crm-app'
    const emit = spyOn(component.selectionChange, 'emit')

    component.changeProduct('portal')

    expect(emit).toHaveBeenCalledWith({ productName: 'portal', appId: null })
  })

  it('renders the saved values as disabled in view mode', async () => {
    component.productName = 'crm'
    component.appId = 'crm-app'
    component.disabled = true
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    const product: HTMLInputElement = fixture.nativeElement.querySelector('#application_selector_productName')
    const app: HTMLInputElement = fixture.nativeElement.querySelector('#application_selector_appId')
    expect(product.value).toBe('crm')
    expect(app.value).toBe('crm-app')
    expect(product.disabled).toBeTrue()
    expect(app.disabled).toBeTrue()
  })

  it('displays required markers and truncates long input text', async () => {
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    const label: HTMLLabelElement = fixture.nativeElement.querySelector('label[for="application_selector_productName"]')
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#application_selector_productName')
    expect(getComputedStyle(label, '::after').content).toContain('*')
    expect(getComputedStyle(input).textOverflow).toBe('ellipsis')
  })

  it('shows invalid fields like the original form without adding visible error rows', async () => {
    component.showValidation = true
    fixture.nativeElement.style.setProperty('--p-floatlabel-invalid-color', 'rgb(255, 0, 0)')
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    const label: HTMLLabelElement = fixture.nativeElement.querySelector('label[for="application_selector_productName"]')
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#application_selector_productName')
    const message: HTMLElement = fixture.nativeElement.querySelector('[role="alert"]')
    expect(getComputedStyle(label).color).toBe('rgb(255, 0, 0)')
    expect(input.classList.contains('p-invalid')).toBeTrue()
    expect(message.getBoundingClientRect().height).toBeLessThanOrEqual(1)
  })

  it('emits changes made through the autocomplete input', async () => {
    component.productName = 'crm'
    component.appId = 'crm-app'
    const emit = spyOn(component.selectionChange, 'emit')
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    const product: HTMLInputElement = fixture.nativeElement.querySelector('#application_selector_productName')
    product.value = 'portal'
    product.dispatchEvent(new Event('input'))

    expect(emit).toHaveBeenCalledWith({ productName: 'portal', appId: null })
  })

  it('reports a loading failure without preventing manual selection', () => {
    searchApplications.and.returnValue(throwError(() => new Error('unavailable')))
    spyOn(console, 'error')
    component.ocxInitRemoteComponent(config)
    expect(component.loadFailed).toBeTrue()
    const emit = spyOn(component.selectionChange, 'emit')
    component.changeProduct('manual')
    component.changeApp('my-app')
    expect(emit).toHaveBeenCalledWith({ productName: 'manual', appId: 'my-app' })
  })
})
